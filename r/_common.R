# Shared base-R helpers for shiny-bridge CLI & runtime scripts (zero external R deps required)

shiny_bridge_user_lib <- function() {
  ul <- Sys.getenv("R_LIBS_USER", unset = "")
  if (!nzchar(ul)) {
    ver <- paste0(R.version$major, ".", strsplit(R.version$minor, "\\.")[[1]][1])
    if (.Platform$OS.type == "windows") {
      local_app <- Sys.getenv("LOCALAPPDATA", unset = path.expand("~"))
      ul <- file.path(local_app, "R", "win-library", ver)
    } else if (identical(Sys.info()[["sysname"]], "Darwin")) {
      ul <- file.path("~", "Library", "R", R.version$arch, ver, "library")
    } else {
      ul <- file.path("~", "R", paste0(R.version$platform, "-library"), ver)
    }
  }
  # Split on platform path separator in case multiple paths are configured
  sep <- if (.Platform$OS.type == "windows") ";" else ":"
  parts <- strsplit(ul, sep, fixed = TRUE)[[1]]
  path.expand(parts[1])
}

shiny_bridge_ensure_libpaths <- function(create = FALSE) {
  ul <- shiny_bridge_user_lib()
  if (create && !dir.exists(ul)) {
    dir.create(ul, recursive = TRUE, showWarnings = FALSE)
  }
  if (dir.exists(ul)) {
    cur <- normalizePath(.libPaths(), mustWork = FALSE)
    ul_norm <- normalizePath(ul, mustWork = FALSE)
    if (!(ul_norm %in% cur)) {
      .libPaths(c(ul, .libPaths()))
    }
  }
  invisible(.libPaths())
}

shiny_bridge_escape_str <- function(s) {
  s <- enc2utf8(as.character(s))
  s <- gsub("\\", "\\\\", s, fixed = TRUE)
  s <- gsub("\"", "\\\"", s, fixed = TRUE)
  s <- gsub("\b", "\\b", s, fixed = TRUE)
  s <- gsub("\f", "\\f", s, fixed = TRUE)
  s <- gsub("\n", "\\n", s, fixed = TRUE)
  s <- gsub("\r", "\\r", s, fixed = TRUE)
  s <- gsub("\t", "\\t", s, fixed = TRUE)
  paste0("\"", s, "\"")
}

shiny_bridge_base_json <- function(x, indent = 0L, pretty = TRUE) {
  pad <- if (pretty) paste(rep("  ", indent), collapse = "") else ""
  pad_inner <- if (pretty) paste(rep("  ", indent + 1L), collapse = "") else ""
  nl <- if (pretty) "\n" else ""
  sep_kv <- if (pretty) ": " else ":"

  if (is.null(x)) return("null")

  if (is.data.frame(x)) {
    if (nrow(x) == 0L) return("[]")
    rows <- vapply(seq_len(nrow(x)), function(i) {
      row_list <- lapply(x, function(col) {
        val <- col[[i]]
        if (inherits(val, c("Date", "POSIXt", "factor"))) as.character(val) else val
      })
      shiny_bridge_base_json(row_list, indent = indent + 1L, pretty = pretty)
    }, character(1))
    if (pretty) {
      return(paste0("[\n", paste0(pad_inner, trimws(rows, which = "left"), collapse = ",\n"), "\n", pad, "]"))
    } else {
      return(paste0("[", paste(rows, collapse = ","), "]"))
    }
  }

  if (is.list(x)) {
    nms <- names(x)
    if (length(x) == 0L) {
      return(if (!is.null(nms)) "{}" else "[]")
    }
    if (!is.null(nms) && any(nzchar(nms))) {
      entries <- vapply(seq_along(x), function(i) {
        k <- if (nzchar(nms[i])) nms[i] else as.character(i)
        v <- shiny_bridge_base_json(x[[i]], indent = indent + 1L, pretty = pretty)
        paste0(pad_inner, shiny_bridge_escape_str(k), sep_kv, v)
      }, character(1))
      return(paste0("{", nl, paste(entries, collapse = paste0(",", nl)), nl, pad, "}"))
    } else {
      entries <- vapply(x, function(el) {
        paste0(pad_inner, shiny_bridge_base_json(el, indent = indent + 1L, pretty = pretty))
      }, character(1))
      return(paste0("[", nl, paste(entries, collapse = paste0(",", nl)), nl, pad, "]"))
    }
  }

  if (inherits(x, c("Date", "POSIXt", "factor"))) {
    x <- as.character(x)
  }

  # Vector vs scalar handling: length-1 atomic becomes scalar unless wrapped in I()
  is_boxed_array <- inherits(x, "AsIs")
  if (length(x) == 0L) return("[]")

  fmt_scalar <- function(v) {
    if (is.na(v)) return("null")
    if (is.logical(v)) return(if (isTRUE(v)) "true" else "false")
    if (is.numeric(v)) {
      if (is.nan(v) || is.infinite(v)) return("null")
      return(format(v, scientific = FALSE, trim = TRUE, digits = 12))
    }
    shiny_bridge_escape_str(as.character(v))
  }

  if (length(x) == 1L && !is_boxed_array) {
    return(fmt_scalar(x[[1]]))
  }

  vals <- vapply(seq_along(x), function(i) fmt_scalar(x[[i]]), character(1))
  paste0("[", paste(vals, collapse = if (pretty) ", " else ","), "]")
}

shiny_bridge_to_json <- function(x, pretty = TRUE) {
  shiny_bridge_ensure_libpaths(create = FALSE)
  if (requireNamespace("jsonlite", quietly = TRUE)) {
    return(as.character(jsonlite::toJSON(
      x,
      auto_unbox = TRUE,
      pretty = pretty,
      null = "null",
      na = "null",
      POSIXt = "ISO8601",
      Date = "ISO8601"
    )))
  }
  shiny_bridge_base_json(x, indent = 0L, pretty = pretty)
}

shiny_bridge_parse_cli_args <- function(args = commandArgs(trailingOnly = TRUE)) {
  opts <- list(positional = character(0))
  i <- 1L
  while (i <= length(args)) {
    a <- args[[i]]
    if (startsWith(a, "--")) {
      eq_pos <- regexpr("=", a, fixed = TRUE)
      if (eq_pos > 0L) {
        key <- substring(a, 3L, eq_pos - 1L)
        val <- substring(a, eq_pos + 1L)
        opts[[key]] <- val
      } else {
        key <- substring(a, 3L)
        if (i < length(args) && !startsWith(args[[i + 1L]], "--")) {
          opts[[key]] <- args[[i + 1L]]
          i <- i + 1L
        } else {
          opts[[key]] <- TRUE
        }
      }
    } else {
      opts$positional <- c(opts$positional, a)
    }
    i <- i + 1L
  }
  opts
}
