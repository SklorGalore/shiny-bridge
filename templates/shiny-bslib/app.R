library(shiny)
library(bslib)
library(bsicons)
library(plotly)
library(reactable)
library(jsonlite)

# Load initial schema for dynamic sidebar defaults
RAW_DATA <- load_raw_data()
SCHEMA <- shiny_bridge_infer_columns(RAW_DATA)
APP_TITLE <- "__SHINY_BRIDGE_APP_TITLE__"

ui <- bslib::page_sidebar(
  title = APP_TITLE,
  fillable = FALSE,
  theme = bslib::bs_theme(version = 5, preset = "shiny", primary = "#2563eb"),
  sidebar = bslib::sidebar(
    title = "Explore & Filter",
    width = 280,
    if (length(SCHEMA$metrics) >= 1L) {
      shiny::selectInput("x_metric", "X-Axis Metric", choices = SCHEMA$metrics, selected = SCHEMA$primary_metric)
    },
    if (length(SCHEMA$metrics) >= 1L) {
      shiny::selectInput("y_metric", "Y-Axis Metric", choices = SCHEMA$metrics, selected = SCHEMA$secondary_metric)
    },
    if (length(SCHEMA$dimensions) >= 1L) {
      shiny::selectInput(
        "group_dim",
        "Group / Color By",
        choices = c("None" = "", SCHEMA$dimensions),
        selected = SCHEMA$primary_dim
      )
    },
    if (!is.null(SCHEMA$primary_dim)) {
      dim_vals <- sort(unique(as.character(RAW_DATA[[SCHEMA$primary_dim]])))
      shiny::selectizeInput(
        "filter_dim",
        paste("Filter", SCHEMA$primary_dim),
        choices = dim_vals,
        selected = dim_vals,
        multiple = TRUE
      )
    },
    if (!is.null(SCHEMA$primary_metric)) {
      rng <- range(RAW_DATA[[SCHEMA$primary_metric]], na.rm = TRUE)
      shiny::sliderInput(
        "filter_range",
        paste(SCHEMA$primary_metric, "Range"),
        min = floor(rng[1]),
        max = ceiling(rng[2]),
        value = c(floor(rng[1]), ceiling(rng[2]))
      )
    },
    shiny::hr(),
    htmltools::tags$small(
      class = "text-muted",
      "Tip: Brush points on the scatter chart or click rows in the table, then use the Agent Bridge (bottom-right) or press Alt+A to annotate any card."
    )
  ),
  shiny_bridge_ui(),
  build_kpi_row(),
  build_chart_row(),
  build_detail_table_card()
)

server <- function(input, output, session) {
  bridge <- shiny_bridge_server(input, output, session)

  filtered_data <- shiny::reactive({
    df <- RAW_DATA
    if (!is.null(SCHEMA$primary_dim) && !is.null(input$filter_dim) && length(input$filter_dim) > 0L) {
      df <- df[as.character(df[[SCHEMA$primary_dim]]) %in% input$filter_dim, , drop = FALSE]
    }
    if (!is.null(SCHEMA$primary_metric) && !is.null(input$filter_range) && length(input$filter_range) == 2L) {
      vals <- df[[SCHEMA$primary_metric]]
      keep <- is.na(vals) | (vals >= input$filter_range[1] & vals <= input$filter_range[2])
      df <- df[keep, , drop = FALSE]
    }
    df
  })

  # Wire two-way selection capture into the Agent Bridge
  bridge$register_plotly("scatter_plot", filtered_data, source_id = "scatter_plot")
  bridge$register_reactable("detail_table_widget", filtered_data)

  # KPI outputs
  output$kpi_row_count <- shiny::renderText({
    format(nrow(filtered_data()), big.mark = ",")
  })

  output$kpi_primary_label <- shiny::renderText({
    m <- input$y_metric %||% SCHEMA$primary_metric %||% "Metric"
    paste("Mean", m)
  })

  output$kpi_primary_value <- shiny::renderText({
    df <- filtered_data()
    m <- input$y_metric %||% SCHEMA$primary_metric
    if (is.null(m) || !(m %in% names(df)) || nrow(df) == 0L) return("--")
    format(round(mean(df[[m]], na.rm = TRUE), 2), big.mark = ",")
  })

  output$kpi_selected_count <- shiny::renderText({
    sels <- bridge$rv$selections
    if (length(sels) == 0L) return("0")
    total <- sum(vapply(sels, function(s) as.integer(s$row_count %||% 0L), integer(1)))
    format(total, big.mark = ",")
  })

  # Interactive Plotly visuals wrapped in safe error boundaries
  output$scatter_plot <- plotly::renderPlotly({
    shiny_bridge_safe_plotly(bridge, "primary_scatter", {
      render_scatter_chart(
        filtered_data(),
        x_col = input$x_metric %||% SCHEMA$primary_metric,
        y_col = input$y_metric %||% SCHEMA$secondary_metric,
        color_col = input$group_dim
      )
    })
  })

  output$breakdown_plot <- plotly::renderPlotly({
    shiny_bridge_safe_plotly(bridge, "category_breakdown", {
      render_breakdown_chart(
        filtered_data(),
        metric_col = input$y_metric %||% SCHEMA$primary_metric,
        group_col = input$group_dim
      )
    })
  })

  # Interactive Reactable detail inspector
  output$detail_table_widget <- reactable::renderReactable({
    shiny_bridge_safe_reactable(bridge, "detail_table", {
      df <- filtered_data()
      show_df <- df[, setdiff(names(df), ".shiny_bridge_row_id"), drop = FALSE]
      char_cols <- names(show_df)[vapply(show_df, function(x) is.character(x) || is.factor(x), logical(1))]
      col_defs <- stats::setNames(
        lapply(char_cols, function(cn) reactable::colDef(minWidth = 150)),
        char_cols
      )
      reactable::reactable(
        show_df,
        rownames = FALSE,
        searchable = TRUE,
        filterable = TRUE,
        striped = TRUE,
        highlight = TRUE,
        compact = TRUE,
        defaultColDef = reactable::colDef(minWidth = 78),
        columns = col_defs,
        selection = "multiple",
        onClick = "select",
        defaultPageSize = 5
      )
    })
  })
}

shiny::shinyApp(ui = ui, server = server)
