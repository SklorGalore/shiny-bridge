# shiny-bridge Two-Way Shiny <-> Agent Collaboration Bridge
# Automatically sourced by Shiny from R/_shiny_bridge.R

shiny_bridge_atomic_write <- function(text, path) {
  dir.create(dirname(path), recursive = TRUE, showWarnings = FALSE)
  tmp <- paste0(path, ".tmp.", Sys.getpid())
  writeLines(text, tmp, useBytes = TRUE)
  ok <- file.rename(tmp, path)
  if (!ok) {
    file.copy(tmp, path, overwrite = TRUE)
    unlink(tmp)
  }
  invisible(path)
}

shiny_bridge_with_row_keys <- function(df) {
  df <- as.data.frame(df)
  if (!(".shiny_bridge_row_id" %in% names(df))) {
    df$.shiny_bridge_row_id <- as.character(seq_len(nrow(df)))
  }
  df
}

shiny_bridge_card <- function(id, title, ..., source_hint = "R/cards.R", full_screen = TRUE, class = NULL) {
  header_el <- bslib::card_header(
    class = "d-flex justify-content-between align-items-center shiny-bridge-card-header",
    htmltools::tags$span(class = "shiny-bridge-card-title-text", title),
    htmltools::tags$button(
      type = "button",
      class = "shiny-bridge-card-comment-btn",
      `data-shiny-bridge-trigger` = id,
      title = paste0("Comment on ", title, " for agent"),
      "Comment"
    )
  )
  card_el <- bslib::card(
    header_el,
    ...,
    full_screen = full_screen,
    class = paste("shiny-bridge-target-card", class)
  )
  htmltools::tagAppendAttributes(
    card_el,
    `data-shiny-bridge-id` = id,
    `data-shiny-bridge-title` = as.character(title),
    `data-shiny-bridge-source` = source_hint
  )
}

shiny_bridge_value_box <- function(id, title, value, ..., source_hint = "R/cards.R") {
  vb <- bslib::value_box(title = title, value = value, ...)
  htmltools::tagAppendAttributes(
    vb,
    class = "shiny-bridge-target-card",
    `data-shiny-bridge-id` = id,
    `data-shiny-bridge-title` = as.character(title),
    `data-shiny-bridge-source` = source_hint
  )
}

shiny_bridge_ui <- function() {
  htmltools::tagList(
    htmltools::tags$head(
      htmltools::tags$link(rel = "stylesheet", type = "text/css", href = "shiny-bridge.css"),
      htmltools::tags$script(src = "shiny-bridge.js")
    ),
    htmltools::tags$div(id = "shiny-bridge-hud-root", class = "shiny-bridge-hud-root")
  )
}

shiny_bridge_error_ui <- function(card_id, err_msg) {
  htmltools::div(
    class = "shiny-bridge-error-boundary",
    htmltools::tags$div(class = "shiny-bridge-error-title", paste0("Render error in card '", card_id, "'")),
    htmltools::tags$pre(class = "shiny-bridge-error-trace", err_msg),
    htmltools::tags$button(
      type = "button",
      class = "shiny-bridge-flag-error-btn",
      `data-shiny-bridge-error-card` = card_id,
      `data-shiny-bridge-error-msg` = err_msg,
      "Send Error to Agent"
    )
  )
}

shiny_bridge_safe_plotly <- function(bridge, card_id, expr) {
  tryCatch({
    res <- force(expr)
    if (!is.null(bridge)) bridge$clear_error(card_id)
    res
  }, error = function(e) {
    msg <- conditionMessage(e)
    if (!is.null(bridge)) bridge$record_error(card_id, msg)
    plotly::plotly_empty(type = "scatter", mode = "markers") |>
      plotly::layout(
        title = list(text = paste0("Error in ", card_id, ": ", msg), font = list(color = "#dc2626", size = 13)),
        xaxis = list(visible = FALSE),
        yaxis = list(visible = FALSE)
      )
  })
}

shiny_bridge_safe_reactable <- function(bridge, card_id, expr) {
  tryCatch({
    res <- force(expr)
    if (!is.null(bridge)) bridge$clear_error(card_id)
    res
  }, error = function(e) {
    msg <- conditionMessage(e)
    if (!is.null(bridge)) bridge$record_error(card_id, msg)
    reactable::reactable(data.frame(Error = paste0("[", card_id, "] ", msg)))
  })
}

shiny_bridge_safe_ui <- function(bridge, card_id, expr) {
  tryCatch({
    res <- force(expr)
    if (!is.null(bridge)) bridge$clear_error(card_id)
    res
  }, error = function(e) {
    msg <- conditionMessage(e)
    if (!is.null(bridge)) bridge$record_error(card_id, msg)
    shiny_bridge_error_ui(card_id, msg)
  })
}

shiny_bridge_read_feedback_items <- function(feedback_path) {
  if (!file.exists(feedback_path)) return(list())
  lines <- readLines(feedback_path, warn = FALSE, encoding = "UTF-8")
  lines <- lines[nzchar(trimws(lines))]
  if (length(lines) == 0L) return(list())
  items <- lapply(lines, function(ln) {
    tryCatch(jsonlite::fromJSON(ln, simplifyVector = FALSE), error = function(e) NULL)
  })
  Filter(Negate(is.null), items)
}

shiny_bridge_sanitize_inputs <- function(raw_inputs) {
  if (length(raw_inputs) == 0L) return(list())
  keep <- !grepl("^(shiny_bridge_|\\.clientdata_|plotly_|__reactable__)", names(raw_inputs))
  filtered <- raw_inputs[keep]
  # Drop bulky or non-JSON-friendly structures
  clean <- list()
  for (nm in names(filtered)) {
    val <- filtered[[nm]]
    if (is.null(val)) next
    if (is.atomic(val) && length(val) <= 50L) {
      clean[[nm]] <- if (inherits(val, c("Date", "POSIXt"))) as.character(val) else val
    }
  }
  clean
}

shiny_bridge_slice_rows_sample <- function(df, max_rows = 40L) {
  if (is.null(df) || !is.data.frame(df) || nrow(df) == 0L) return(list())
  sub_df <- utils::head(df, max_rows)
  drop_cols <- intersect(".shiny_bridge_row_id", names(sub_df))
  if (length(drop_cols) > 0L) {
    sub_df <- sub_df[, setdiff(names(sub_df), drop_cols), drop = FALSE]
  }
  # Convert factors/dates cleanly
  for (cn in names(sub_df)) {
    if (inherits(sub_df[[cn]], c("Date", "POSIXt", "factor"))) {
      sub_df[[cn]] <- as.character(sub_df[[cn]])
    }
  }
  sub_df
}

shiny_bridge_server <- function(input, output, session, app_dir = Sys.getenv("SHINY_BRIDGE_APP_DIR", unset = getwd())) {
  bridge_dir <- file.path(app_dir, ".shiny-bridge")
  dir.create(bridge_dir, recursive = TRUE, showWarnings = FALSE)
  state_path <- file.path(bridge_dir, "state.json")
  feedback_path <- file.path(bridge_dir, "feedback.jsonl")

  rv <- shiny::reactiveValues(
    selections = list(),
    errors = list(),
    meta = list(
      app_dir = normalizePath(app_dir, mustWork = FALSE),
      url = Sys.getenv("SHINY_BRIDGE_SERVER_URL", unset = "")
    ),
    state_tick = 0L
  )

  record_error <- function(card_id, msg) {
    errs <- shiny::isolate(rv$errors)
    errs[[card_id]] <- list(
      card_id = card_id,
      message = as.character(msg),
      timestamp = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
    )
    rv$errors <- errs
    rv$state_tick <- shiny::isolate(rv$state_tick) + 1L
  }

  clear_error <- function(card_id) {
    errs <- shiny::isolate(rv$errors)
    if (!is.null(errs[[card_id]])) {
      errs[[card_id]] <- NULL
      rv$errors <- errs
      rv$state_tick <- shiny::isolate(rv$state_tick) + 1L
    }
  }

  update_selection <- function(widget_id, event_type, selected_df = NULL, keys = character(0), raw_points = NULL) {
    sels <- shiny::isolate(rv$selections)
    row_cnt <- if (!is.null(selected_df) && is.data.frame(selected_df)) nrow(selected_df) else length(keys)
    if (row_cnt == 0L && (is.null(raw_points) || length(raw_points) == 0L)) {
      sels[[widget_id]] <- NULL
    } else {
      sels[[widget_id]] <- list(
        widget_id = widget_id,
        event_type = event_type,
        updated_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
        row_count = as.integer(if (row_cnt > 0L) row_cnt else nrow(raw_points)),
        keys = utils::head(as.character(keys), 100L),
        sample_rows = shiny_bridge_slice_rows_sample(selected_df, 40L)
      )
    }
    rv$selections <- sels
    rv$state_tick <- shiny::isolate(rv$state_tick) + 1L

    # Push live selection summary to browser HUD
    total_rows <- sum(vapply(sels, function(s) as.integer(s$row_count %||% 0L), integer(1)))
    session$sendCustomMessage("shiny_bridge_selection_sync", list(
      total_selected = total_rows,
      widgets = lapply(sels, function(s) list(widget_id = s$widget_id, row_count = s$row_count, event_type = s$event_type))
    ))
  }

  register_plotly <- function(widget_id, data_reactive, source_id = widget_id, key_col = ".shiny_bridge_row_id") {
    shiny::observeEvent(
      plotly::event_data("plotly_selected", source = source_id, priority = "event"),
      ignoreNULL = FALSE,
      {
        ev <- plotly::event_data("plotly_selected", source = source_id)
        if (is.null(ev) || nrow(ev) == 0L) {
          update_selection(widget_id, "plotly_selected", NULL)
          return()
        }
        df <- tryCatch(data_reactive(), error = function(e) NULL)
        matched <- NULL
        keys <- character(0)
        if (!is.null(df) && is.data.frame(df)) {
          if ("key" %in% names(ev) && key_col %in% names(df)) {
            keys <- unique(as.character(ev$key))
            matched <- df[as.character(df[[key_col]]) %in% keys, , drop = FALSE]
          } else if ("pointNumber" %in% names(ev)) {
            idx <- unique(as.integer(ev$pointNumber) + 1L)
            idx <- idx[idx >= 1L & idx <= nrow(df)]
            matched <- df[idx, , drop = FALSE]
            keys <- as.character(idx)
          }
        }
        update_selection(widget_id, "plotly_selected", matched, keys = keys, raw_points = ev)
      }
    )

    shiny::observeEvent(
      plotly::event_data("plotly_click", source = source_id, priority = "event"),
      {
        ev <- plotly::event_data("plotly_click", source = source_id)
        if (is.null(ev) || nrow(ev) == 0L) return()
        df <- tryCatch(data_reactive(), error = function(e) NULL)
        matched <- NULL
        keys <- character(0)
        if (!is.null(df) && is.data.frame(df)) {
          if ("key" %in% names(ev) && key_col %in% names(df)) {
            keys <- unique(as.character(ev$key))
            matched <- df[as.character(df[[key_col]]) %in% keys, , drop = FALSE]
          } else if ("pointNumber" %in% names(ev)) {
            idx <- unique(as.integer(ev$pointNumber) + 1L)
            idx <- idx[idx >= 1L & idx <= nrow(df)]
            matched <- df[idx, , drop = FALSE]
            keys <- as.character(idx)
          }
        }
        update_selection(widget_id, "plotly_click", matched, keys = keys, raw_points = ev)
      }
    )
  }

  register_reactable <- function(widget_id, data_reactive) {
    shiny::observe({
      sel_idx <- reactable::getReactableState(widget_id, "selected")
      df <- tryCatch(data_reactive(), error = function(e) NULL)
      if (is.null(sel_idx) || length(sel_idx) == 0L || is.null(df) || nrow(df) == 0L) {
        update_selection(widget_id, "reactable_selected", NULL)
      } else {
        idx <- sel_idx[sel_idx >= 1L & sel_idx <= nrow(df)]
        matched <- df[idx, , drop = FALSE]
        update_selection(widget_id, "reactable_selected", matched, keys = as.character(idx))
      }
    })
  }

  # Debounced live state snapshot writer -> .shiny-bridge/state.json
  live_snapshot <- shiny::reactive({
    rv$state_tick
    all_inputs <- shiny::reactiveValuesToList(input)
    list(
      updated_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
      session_token = substr(session$token, 1L, 12L),
      app_dir = rv$meta$app_dir,
      url = rv$meta$url,
      active_inputs = shiny_bridge_sanitize_inputs(all_inputs),
      selections = rv$selections,
      errors = rv$errors
    )
  }) |> shiny::debounce(350)

  shiny::observe({
    snap <- live_snapshot()
    json_str <- jsonlite::toJSON(snap, auto_unbox = TRUE, pretty = TRUE, null = "null", na = "null")
    shiny_bridge_atomic_write(as.character(json_str), state_path)
  })

  # Receive feedback / card annotations / pinned selections from the browser HUD
  shiny::observeEvent(input$shiny_bridge_submit_feedback, {
    payload <- input$shiny_bridge_submit_feedback
    if (is.null(payload) || !is.list(payload)) return()

    fb_id <- sprintf("fb_%d_%04d", as.integer(Sys.time()), sample.int(9999L, 1L))
    all_inputs <- shiny::isolate(shiny::reactiveValuesToList(input))
    sels <- shiny::isolate(rv$selections)

    item <- list(
      id = fb_id,
      timestamp = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
      status = "pending",
      type = as.character(payload$type %||% "card_comment"),
      card_id = payload$card_id %||% NULL,
      card_title = payload$card_title %||% NULL,
      source_hint = payload$source_hint %||% NULL,
      message = as.character(payload$message %||% ""),
      active_inputs = shiny_bridge_sanitize_inputs(all_inputs),
      selections = sels
    )

    line <- as.character(jsonlite::toJSON(item, auto_unbox = TRUE, null = "null", na = "null"))
    cat(paste0(line, "\n"), file = feedback_path, append = TRUE)

    # Notify browser HUD immediately
    session$sendCustomMessage("shiny_bridge_feedback_ack", list(id = fb_id, status = "pending"))
  })

  # Allow clearing selections from the HUD
  shiny::observeEvent(input$shiny_bridge_clear_selections, {
    rv$selections <- list()
    rv$state_tick <- shiny::isolate(rv$state_tick) + 1L
    session$sendCustomMessage("shiny_bridge_selection_sync", list(total_selected = 0L, widgets = list()))
  })

  # Poll feedback.jsonl so user sees when the agent marks comments as resolved
  feedback_feed <- shiny::reactivePoll(
    intervalMillis = 1200,
    session = session,
    checkFunc = function() {
      if (!file.exists(feedback_path)) return(0)
      info <- file.info(feedback_path)
      paste(as.numeric(info$mtime), info$size)
    },
    valueFunc = function() {
      items <- shiny_bridge_read_feedback_items(feedback_path)
      utils::tail(items, 25L)
    }
  )

  shiny::observe({
    items <- feedback_feed()
    pending_count <- sum(vapply(items, function(x) identical(x$status, "pending"), logical(1)))
    session$sendCustomMessage("shiny_bridge_feedback_sync", list(
      pending_count = as.integer(pending_count),
      items = items
    ))
  })

  list(
    rv = rv,
    record_error = record_error,
    clear_error = clear_error,
    register_plotly = register_plotly,
    register_reactable = register_reactable,
    update_selection = update_selection
  )
}

`%||%` <- function(a, b) if (!is.null(a) && length(a) > 0L) a else b
