# Modular Dashboard Cards & Interactive Visuals (edit freely — Shiny hot-reloads on save!)

build_kpi_row <- function() {
  bslib::layout_columns(
    col_widths = c(4, 4, 4),
    shiny_bridge_value_box(
      id = "kpi_rows",
      title = "Filtered Records",
      value = shiny::textOutput("kpi_row_count", inline = TRUE),
      showcase = bsicons::bs_icon("table"),
      theme = "primary",
      source_hint = "R/cards.R"
    ),
    shiny_bridge_value_box(
      id = "kpi_primary_avg",
      title = shiny::textOutput("kpi_primary_label", inline = TRUE),
      value = shiny::textOutput("kpi_primary_value", inline = TRUE),
      showcase = bsicons::bs_icon("graph-up"),
      theme = "teal",
      source_hint = "R/cards.R"
    ),
    shiny_bridge_value_box(
      id = "kpi_selected",
      title = "Selected in Charts/Table",
      value = shiny::textOutput("kpi_selected_count", inline = TRUE),
      showcase = bsicons::bs_icon("cursor-fill"),
      theme = "indigo",
      source_hint = "R/cards.R"
    )
  )
}

build_chart_row <- function() {
  bslib::layout_columns(
    col_widths = c(7, 5),
    shiny_bridge_card(
      id = "primary_scatter",
      title = "Interactive Relationship Explorer (Box/Lasso Select Enabled)",
      source_hint = "R/cards.R",
      plotly::plotlyOutput("scatter_plot", height = "380px")
    ),
    shiny_bridge_card(
      id = "category_breakdown",
      title = "Group Breakdown",
      source_hint = "R/cards.R",
      plotly::plotlyOutput("breakdown_plot", height = "380px")
    )
  )
}

build_detail_table_card <- function() {
  shiny_bridge_card(
    id = "detail_table",
    title = "Interactive Record Inspector (Click Rows to Select for Agent)",
    source_hint = "R/cards.R",
    reactable::reactableOutput("detail_table_widget")
  )
}

render_scatter_chart <- function(df, x_col, y_col, color_col = NULL) {
  shiny::validate(shiny::need(nrow(df) > 0L, "No records match the current filters."))
  shiny::validate(shiny::need(!is.null(x_col) && !is.null(y_col), "Select numeric columns to plot."))

  p <- plotly::plot_ly(
    data = df,
    x = stats::as.formula(paste0("~`", x_col, "`")),
    y = stats::as.formula(paste0("~`", y_col, "`")),
    color = if (!is.null(color_col) && nzchar(color_col) && color_col %in% names(df)) {
      stats::as.formula(paste0("~as.factor(`", color_col, "`)"))
    } else NULL,
    key = ~.shiny_bridge_row_id,
    source = "scatter_plot",
    type = "scatter",
    mode = "markers",
    marker = list(size = 10, opacity = 0.82),
    hovertemplate = paste0(
      "<b>", x_col, "</b>: %{x}<br>",
      "<b>", y_col, "</b>: %{y}<extra></extra>"
    )
  ) |>
    plotly::layout(
      dragmode = "select",
      xaxis = list(title = x_col),
      yaxis = list(title = y_col),
      legend = list(orientation = "h", y = -0.2),
      margin = list(t = 20, r = 20, b = 50, l = 55)
    ) |>
    plotly::event_register("plotly_selected") |>
    plotly::event_register("plotly_click")
  p
}

render_breakdown_chart <- function(df, metric_col, group_col = NULL) {
  shiny::validate(shiny::need(nrow(df) > 0L, "No records match the current filters."))
  shiny::validate(shiny::need(!is.null(metric_col), "Select a numeric metric."))

  if (!is.null(group_col) && nzchar(group_col) && group_col %in% names(df)) {
    grp <- as.factor(df[[group_col]])
    agg <- stats::aggregate(df[[metric_col]], by = list(group = grp), FUN = function(z) mean(z, na.rm = TRUE))
    names(agg) <- c("group", "avg_val")

    plotly::plot_ly(
      data = agg,
      x = ~group,
      y = ~avg_val,
      type = "bar",
      source = "breakdown_plot",
      marker = list(color = "#0d9488")
    ) |>
      plotly::layout(
        xaxis = list(title = group_col),
        yaxis = list(title = paste("Mean", metric_col)),
        margin = list(t = 20, r = 20, b = 50, l = 55)
      )
  } else {
    plotly::plot_ly(
      data = df,
      x = stats::as.formula(paste0("~`", metric_col, "`")),
      type = "histogram",
      source = "breakdown_plot",
      marker = list(color = "#2563eb")
    ) |>
      plotly::layout(
        xaxis = list(title = metric_col),
        yaxis = list(title = "Count"),
        margin = list(t = 20, r = 20, b = 50, l = 55)
      )
  }
}
