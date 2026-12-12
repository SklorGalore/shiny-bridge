#!/usr/bin/env Rscript

# Automated Dataset Profiler & Dashboard Blueprint Recommender (works on base R, upgrades when optional readers exist)
initial_args <- commandArgs(trailingOnly = FALSE)
file_arg <- grep("^--file=", initial_args, value = TRUE)
script_dir <- if (length(file_arg) > 0) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else getwd()
source(file.path(script_dir, "_common.R"))

shiny_bridge_ensure_libpaths(create = FALSE)
opts <- shiny_bridge_parse_cli_args()

source_spec <- if (!is.null(opts$source)) opts$source else if (length(opts$positional) >= 1L) opts$positional[[1]] else NULL
if (is.null(source_spec) || !nzchar(source_spec)) {
  stop("Usage: Rscript profile_data.R <data-path-or-r-dataset> [--out-json <path>] [--format md|json] [--table <name>]")
}

out_json <- opts[["out-json"]]
fmt <- if (!is.null(opts$format)) tolower(opts$format) else "md"
max_rows_scan <- if (!is.null(opts[["max-rows"]])) as.integer(opts[["max-rows"]]) else 100000L

load_dataset <- function(spec, table_name = opts$table) {
  if (file.exists(spec)) {
    ext <- tolower(tools::file_ext(spec))
    if (ext %in% c("csv", "txt")) {
      df <- utils::read.csv(spec, stringsAsFactors = FALSE, check.names = FALSE, na.strings = c("", "NA", "N/A", "null", "NULL"))
      return(list(data = df, kind = "csv", label = basename(spec), loader_hint = sprintf("read.csv(%s, stringsAsFactors = FALSE, check.names = FALSE)", deparse(normalizePath(spec)))))
    }
    if (ext == "tsv") {
      df <- utils::read.delim(spec, stringsAsFactors = FALSE, check.names = FALSE, na.strings = c("", "NA", "N/A", "null", "NULL"))
      return(list(data = df, kind = "tsv", label = basename(spec), loader_hint = sprintf("read.delim(%s, stringsAsFactors = FALSE, check.names = FALSE)", deparse(normalizePath(spec)))))
    }
    if (ext == "rds") {
      obj <- readRDS(spec)
      df <- as.data.frame(obj)
      return(list(data = df, kind = "rds", label = basename(spec), loader_hint = sprintf("as.data.frame(readRDS(%s))", deparse(normalizePath(spec)))))
    }
    if (ext %in% c("rdata", "rda")) {
      env <- new.env(parent = emptyenv())
      nms <- load(spec, envir = env)
      chosen <- if (!is.null(table_name) && table_name %in% nms) table_name else nms[[1]]
      df <- as.data.frame(env[[chosen]])
      return(list(data = df, kind = "rdata", label = paste0(basename(spec), "::", chosen), loader_hint = sprintf("get(load(%s)[1])", deparse(normalizePath(spec)))))
    }
    if (ext %in% c("parquet", "feather", "ipc")) {
      if (requireNamespace("arrow", quietly = TRUE)) {
        df <- if (ext == "parquet") as.data.frame(arrow::read_parquet(spec)) else as.data.frame(arrow::read_feather(spec))
        fn <- if (ext == "parquet") "arrow::read_parquet" else "arrow::read_feather"
        return(list(data = df, kind = ext, label = basename(spec), loader_hint = sprintf("as.data.frame(%s(%s))", fn, deparse(normalizePath(spec)))))
      }
      stop(sprintf("Reading .%s requires the 'arrow' R package (`Rscript -e 'install.packages(\"arrow\")'`).", ext))
    }
    if (ext == "json") {
      if (requireNamespace("jsonlite", quietly = TRUE)) {
        df <- as.data.frame(jsonlite::fromJSON(spec, flatten = TRUE))
        return(list(data = df, kind = "json", label = basename(spec), loader_hint = sprintf("as.data.frame(jsonlite::fromJSON(%s, flatten = TRUE))", deparse(normalizePath(spec)))))
      }
      stop("Reading .json files requires the 'jsonlite' package (`shiny-bridge bootstrap`).")
    }
    if (ext %in% c("sqlite", "db", "duckdb")) {
      if (requireNamespace("DBI", quietly = TRUE)) {
        drv <- if (ext == "duckdb" && requireNamespace("duckdb", quietly = TRUE)) duckdb::duckdb() else if (requireNamespace("RSQLite", quietly = TRUE)) RSQLite::SQLite() else NULL
        if (is.null(drv)) stop(sprintf("Install RSQLite or duckdb to profile .%s databases.", ext))
        con <- DBI::dbConnect(drv, spec)
        on.exit(DBI::dbDisconnect(con), add = TRUE)
        tbls <- DBI::dbListTables(con)
        if (length(tbls) == 0L) stop("Database contains no tables.")
        chosen <- if (!is.null(table_name) && table_name %in% tbls) table_name else tbls[[1]]
        df <- DBI::dbGetQuery(con, sprintf("SELECT * FROM \"%s\" LIMIT %d", chosen, max_rows_scan))
        return(list(data = df, kind = ext, label = paste0(basename(spec), "::", chosen), tables = tbls, loader_hint = sprintf("DBI::dbReadTable(con, %s)", deparse(chosen))))
      }
      stop("Reading SQLite/DuckDB files requires 'DBI' and 'RSQLite'/'duckdb'.")
    }
    if (ext %in% c("xlsx", "xls")) {
      if (requireNamespace("readxl", quietly = TRUE)) {
        df <- as.data.frame(readxl::read_excel(spec, sheet = if (!is.null(table_name)) table_name else 1L))
        return(list(data = df, kind = ext, label = basename(spec), loader_hint = sprintf("as.data.frame(readxl::read_excel(%s))", deparse(normalizePath(spec)))))
      }
      stop("Reading Excel files requires the 'readxl' package.")
    }
    # Fallback attempt via read.csv
    df <- utils::read.csv(spec, stringsAsFactors = FALSE, check.names = FALSE)
    return(list(data = df, kind = "delimited", label = basename(spec), loader_hint = sprintf("read.csv(%s, stringsAsFactors = FALSE)", deparse(normalizePath(spec)))))
  }

  # Built-in R dataset (e.g., "mtcars", "iris", or "ggplot2::diamonds")
  env <- new.env(parent = emptyenv())
  if (grepl("::", spec, fixed = TRUE)) {
    parts <- strsplit(spec, "::", fixed = TRUE)[[1]]
    pkg <- parts[[1]]
    ds <- parts[[2]]
    if (!requireNamespace(pkg, quietly = TRUE)) {
      stop(sprintf("Package '%s' is not installed for dataset '%s'.", pkg, spec))
    }
    utils::data(list = ds, package = pkg, envir = env)
    raw_obj <- env[[ds]]
    df <- as.data.frame(raw_obj)
    if (!is.null(rownames(raw_obj)) && !identical(rownames(raw_obj), as.character(seq_len(nrow(df))))) {
      df <- cbind(.row_id = rownames(raw_obj), df, stringsAsFactors = FALSE)
    }
    return(list(data = df, kind = "r_dataset", label = spec, loader_hint = sprintf("as.data.frame(%s::%s)", pkg, ds)))
  } else {
    suppressWarnings(utils::data(list = spec, envir = env))
    if (exists(spec, envir = env, inherits = FALSE)) {
      raw_obj <- env[[spec]]
    } else if (exists(spec, envir = baseenv(), inherits = TRUE)) {
      raw_obj <- get(spec, envir = asNamespace("datasets"))
    } else {
      stop(sprintf("File or R dataset '%s' not found.", spec))
    }
    df <- as.data.frame(raw_obj)
    if (!is.null(rownames(raw_obj)) && !identical(rownames(raw_obj), as.character(seq_len(nrow(df))))) {
      df <- cbind(record_name = rownames(raw_obj), df, stringsAsFactors = FALSE)
    }
    return(list(data = df, kind = "r_dataset", label = spec, loader_hint = sprintf("{ d <- as.data.frame(datasets::%s); if (!identical(rownames(d), as.character(seq_len(nrow(d))))) d <- cbind(record_name = rownames(d), d, stringsAsFactors = FALSE); d }", spec)))
  }
}

try_detect_temporal <- function(vec) {
  if (inherits(vec, c("Date", "POSIXt"))) return(vec)
  if (!is.character(vec) && !is.factor(vec)) return(NULL)
  non_na <- as.character(vec[!is.na(vec)])
  if (length(non_na) == 0L) return(NULL)
  sample_vals <- utils::head(non_na, 50L)
  # Match ISO dates YYYY-MM-DD or YYYY/MM/DD
  if (mean(grepl("^\\d{4}[-/]\\d{2}[-/]\\d{2}([ T]\\d{2}:\\d{2}(:\\d{2})?)?", sample_vals)) >= 0.85) {
    parsed <- tryCatch(as.Date(substr(as.character(vec), 1, 10), format = if (grepl("/", sample_vals[[1]], fixed = TRUE)) "%Y/%m/%d" else "%Y-%m-%d"), error = function(e) NULL)
    if (!is.null(parsed) && sum(!is.na(parsed)) >= 0.8 * length(non_na)) {
      return(parsed)
    }
  }
  NULL
}

loaded <- load_dataset(source_spec)
df_full <- loaded$data
total_rows <- nrow(df_full)
total_cols <- ncol(df_full)
sampled <- FALSE
df <- df_full
if (total_rows > max_rows_scan) {
  set.seed(42)
  df <- df_full[sort(sample.int(total_rows, max_rows_scan)), , drop = FALSE]
  sampled <- TRUE
}

dup_count <- sum(duplicated(df))

columns_profile <- lapply(names(df), function(col_name) {
  col <- df[[col_name]]
  r_class <- paste(class(col), collapse = "/")
  n <- length(col)
  na_cnt <- sum(is.na(col))
  na_pct <- if (n > 0L) round(100 * na_cnt / n, 2) else 0
  non_na <- col[!is.na(col)]
  n_unique <- length(unique(non_na))

  temporal_parsed <- try_detect_temporal(col)
  if (!is.null(temporal_parsed)) {
    valid_t <- temporal_parsed[!is.na(temporal_parsed)]
    return(list(
      name = col_name,
      r_class = r_class,
      role = "temporal",
      missing_count = na_cnt,
      missing_pct = na_pct,
      unique_count = n_unique,
      min_date = if (length(valid_t) > 0L) as.character(min(valid_t)) else NULL,
      max_date = if (length(valid_t) > 0L) as.character(max(valid_t)) else NULL
    ))
  }

  if (is.logical(col) || (is.numeric(col) && n_unique == 2L && all(unique(non_na) %in% c(0, 1)))) {
    tbl <- sort(table(as.character(non_na)), decreasing = TRUE)
    top_vals <- lapply(names(tbl), function(k) list(value = k, count = as.integer(tbl[[k]])))
    return(list(
      name = col_name,
      r_class = r_class,
      role = "boolean",
      missing_count = na_cnt,
      missing_pct = na_pct,
      unique_count = n_unique,
      top_values = top_vals
    ))
  }

  if (is.numeric(col)) {
    is_id_like <- (n > 10L && n_unique == length(non_na) && grepl("(^id$|_id$|id$|^key$)", tolower(col_name)))
    is_low_card_dim <- (!is_id_like && n >= 20L && n_unique <= 8L && all(non_na == floor(non_na)))
    role <- if (is_id_like) "id" else if (is_low_card_dim) "dimension_numeric" else "metric"

    if (length(non_na) > 0L) {
      qs <- stats::quantile(non_na, probs = c(0, 0.25, 0.5, 0.75, 1), names = FALSE)
      iqr <- qs[[4]] - qs[[2]]
      outliers <- if (iqr > 0) sum(non_na < (qs[[2]] - 1.5 * iqr) | non_na > (qs[[4]] + 1.5 * iqr)) else 0L
      info <- list(
        name = col_name,
        r_class = r_class,
        role = role,
        missing_count = na_cnt,
        missing_pct = na_pct,
        unique_count = n_unique,
        min = round(qs[[1]], 4),
        q25 = round(qs[[2]], 4),
        median = round(qs[[3]], 4),
        mean = round(mean(non_na), 4),
        q75 = round(qs[[4]], 4),
        max = round(qs[[5]], 4),
        sd = if (length(non_na) > 1L) round(stats::sd(non_na), 4) else 0,
        outlier_count = as.integer(outliers)
      )
    } else {
      info <- list(name = col_name, r_class = r_class, role = role, missing_count = na_cnt, missing_pct = na_pct, unique_count = 0L)
    }
    return(info)
  }

  # Character / Factor
  ch <- as.character(non_na)
  avg_len <- if (length(ch) > 0L) mean(nchar(ch)) else 0
  is_id <- (n > 5L && n_unique == length(ch) && avg_len < 60)
  role <- if (is_id) "id" else if (n_unique > max(50L, 0.6 * max(1L, length(ch))) && avg_len > 30) "free_text" else "dimension"

  tbl <- utils::head(sort(table(ch), decreasing = TRUE), 8L)
  top_vals <- lapply(names(tbl), function(k) {
    list(value = k, count = as.integer(tbl[[k]]), pct = round(100 * as.integer(tbl[[k]]) / max(1L, length(ch)), 1))
  })

  list(
    name = col_name,
    r_class = r_class,
    role = role,
    missing_count = na_cnt,
    missing_pct = na_pct,
    unique_count = n_unique,
    top_values = top_vals
  )
})

# Group columns by role
roles_map <- vapply(columns_profile, function(c) c$role, character(1))
col_names <- vapply(columns_profile, function(c) c$name, character(1))
metrics <- col_names[roles_map == "metric"]
dimensions <- col_names[roles_map %in% c("dimension", "dimension_numeric", "boolean")]
temporals <- col_names[roles_map == "temporal"]
ids <- col_names[roles_map == "id"]

# Compute top numeric correlations
top_correlations <- list()
if (length(metrics) >= 2L) {
  num_mat <- df[, metrics, drop = FALSE]
  cor_mat <- suppressWarnings(stats::cor(num_mat, use = "pairwise.complete.obs"))
  pairs <- list()
  for (i in seq_len( ncol(cor_mat) - 1L )) {
    for (j in (i + 1L):ncol(cor_mat)) {
      r_val <- cor_mat[i, j]
      if (!is.na(r_val)) {
        pairs[[length(pairs) + 1L]] <- list(
          col_x = colnames(cor_mat)[[i]],
          col_y = colnames(cor_mat)[[j]],
          r = round(r_val, 3)
        )
      }
    }
  }
  if (length(pairs) > 0L) {
    ord <- order(vapply(pairs, function(p) abs(p$r), numeric(1)), decreasing = TRUE)
    top_correlations <- utils::head(pairs[ord], 5L)
  }
}

# Build dashboard recommendations
recommended_filters <- list()
if (length(temporals) >= 1L) {
  recommended_filters[[length(recommended_filters) + 1L]] <- list(
    column = temporals[[1]],
    control = "shiny::dateRangeInput",
    reason = "Primary date/time axis filter"
  )
}
for (d in utils::head(dimensions, 3L)) {
  recommended_filters[[length(recommended_filters) + 1L]] <- list(
    column = d,
    control = "shiny::selectizeInput (multiple = TRUE)",
    reason = "Categorical slice-and-dice filter"
  )
}
if (length(metrics) >= 1L) {
  recommended_filters[[length(recommended_filters) + 1L]] <- list(
    column = metrics[[1]],
    control = "shiny::sliderInput",
    reason = "Numeric threshold range filter"
  )
}

recommended_charts <- list()
if (length(temporals) >= 1L && length(metrics) >= 1L) {
  recommended_charts[[length(recommended_charts) + 1L]] <- list(
    id = "trend_over_time",
    type = "plotly_line_or_area",
    x = temporals[[1]],
    y = metrics[[1]],
    color = if (length(dimensions) >= 1L) dimensions[[1]] else NULL,
    description = sprintf("Time-series trend of %s over %s%s", metrics[[1]], temporals[[1]],
                          if (length(dimensions) >= 1L) paste0(" grouped by ", dimensions[[1]]) else "")
  )
}
if (length(metrics) >= 2L) {
  cx <- if (length(top_correlations) > 0L) top_correlations[[1]]$col_x else metrics[[1]]
  cy <- if (length(top_correlations) > 0L) top_correlations[[1]]$col_y else metrics[[2]]
  recommended_charts[[length(recommended_charts) + 1L]] <- list(
    id = "metric_relationship",
    type = "plotly_scatter_brushable",
    x = cx,
    y = cy,
    color = if (length(dimensions) >= 1L) dimensions[[1]] else NULL,
    description = sprintf("Interactive brushable scatter plot of %s vs %s (linked to detail table)", cy, cx)
  )
}
if (length(dimensions) >= 1L && length(metrics) >= 1L) {
  recommended_charts[[length(recommended_charts) + 1L]] <- list(
    id = "category_breakdown",
    type = "plotly_bar_or_box",
    x = dimensions[[1]],
    y = metrics[[1]],
    description = sprintf("Distribution / comparison of %s across %s", metrics[[1]], dimensions[[1]])
  )
} else if (length(metrics) >= 1L) {
  recommended_charts[[length(recommended_charts) + 1L]] <- list(
    id = "metric_distribution",
    type = "plotly_histogram",
    x = metrics[[1]],
    description = sprintf("Distribution histogram of %s", metrics[[1]])
  )
}

profile_obj <- list(
  dataset = loaded$label,
  source = source_spec,
  kind = loaded$kind,
  loader_r_expr = loaded$loader_hint,
  profiled_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
  row_count = total_rows,
  col_count = total_cols,
  sampled = sampled,
  duplicate_rows = dup_count,
  roles = list(
    metrics = I(metrics),
    dimensions = I(dimensions),
    temporals = I(temporals),
    ids = I(ids)
  ),
  columns = columns_profile,
  top_correlations = top_correlations,
  recommendations = list(
    kpis = I(utils::head(metrics, 3L)),
    filters = recommended_filters,
    charts = recommended_charts
  )
)

json_text <- shiny_bridge_to_json(profile_obj, pretty = TRUE)
if (!is.null(out_json) && nzchar(out_json)) {
  dir.create(dirname(out_json), recursive = TRUE, showWarnings = FALSE)
  writeLines(json_text, out_json, useBytes = TRUE)
}

if (fmt == "json") {
  cat(json_text, "\n")
} else {
  cat(sprintf("# Dataset Profile: `%s`\n\n", profile_obj$dataset))
  cat(sprintf("- **Rows**: %d%s | **Columns**: %d | **Duplicate Rows**: %d\n",
              total_rows, if (sampled) sprintf(" (sampled %d)", nrow(df)) else "", total_cols, dup_count))
  cat(sprintf("- **R Loader**: `%s`\n", profile_obj$loader_r_expr))
  cat(sprintf("- **Metrics (%d)**: %s\n", length(metrics), if (length(metrics)) paste0("`", metrics, "`", collapse = ", ") else "_none_"))
  cat(sprintf("- **Dimensions (%d)**: %s\n", length(dimensions), if (length(dimensions)) paste0("`", dimensions, "`", collapse = ", ") else "_none_"))
  cat(sprintf("- **Temporal (%d)**: %s\n", length(temporals), if (length(temporals)) paste0("`", temporals, "`", collapse = ", ") else "_none_"))
  cat(sprintf("- **IDs (%d)**: %s\n\n", length(ids), if (length(ids)) paste0("`", ids, "`", collapse = ", ") else "_none_"))

  cat("## Column Summary\n\n")
  cat("| Column | Role | Class | Missing % | Unique | Summary |\n")
  cat("| :--- | :--- | :--- | ---: | ---: | :--- |\n")
  for (c in columns_profile) {
    detail <- if (c$role %in% c("metric", "dimension_numeric") && !is.null(c$min)) {
      sprintf("min=%s, med=%s, mean=%s, max=%s (outliers=%d)", c$min, c$median, c$mean, c$max, c$outlier_count)
    } else if (c$role == "temporal") {
      sprintf("%s to %s", c$min_date, c$max_date)
    } else if (!is.null(c$top_values) && length(c$top_values) > 0L) {
      tops <- vapply(utils::head(c$top_values, 3L), function(tv) sprintf("%s (%d)", tv$value, tv$count), character(1))
      paste("top:", paste(tops, collapse = ", "))
    } else {
      sprintf("%d unique values", c$unique_count)
    }
    cat(sprintf("| `%s` | %s | `%s` | %s%% | %d | %s |\n",
                c$name, c$role, c$r_class, c$missing_pct, c$unique_count, detail))
  }

  if (length(top_correlations) > 0L) {
    cat("\n## Strongest Numeric Correlations\n")
    for (p in top_correlations) {
      cat(sprintf("- `%s` vs `%s`: **r = %s**\n", p$col_x, p$col_y, p$r))
    }
  }

  cat("\n## Recommended Dashboard Blueprint\n")
  if (length(recommended_filters) > 0L) {
    cat("- **Sidebar Filters**: ",
        paste(vapply(recommended_filters, function(f) sprintf("`%s` (%s)", f$column, f$control), character(1)), collapse = ", "),
        "\n", sep = "")
  }
  for (ch in recommended_charts) {
    cat(sprintf("- **Card `%s`** (`%s`): %s\n", ch$id, ch$type, ch$description))
  }
  if (!is.null(out_json) && nzchar(out_json)) {
    cat(sprintf("\n_Saved full JSON profile to `%s`._\n", out_json))
  }
}
