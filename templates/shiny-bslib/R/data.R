# Dataset loading and reactive filtering pipeline for shiny-bridge
# Edit `load_raw_data()` to load your CSV, Parquet, RDS, SQLite, or DuckDB dataset.

load_raw_data <- function() {
  # __SHINY_BRIDGE_DATA_LOADER__
  d <- as.data.frame(datasets::mtcars)
  if (!identical(rownames(d), as.character(seq_len(nrow(d))))) {
    d <- cbind(record_name = rownames(d), d, stringsAsFactors = FALSE)
  }
  shiny_bridge_with_row_keys(d)
}

shiny_bridge_infer_columns <- function(df) {
  cols <- setdiff(names(df), ".shiny_bridge_row_id")
  is_num <- vapply(cols, function(c) is.numeric(df[[c]]), logical(1))
  n_uniq <- vapply(cols, function(c) length(unique(df[[c]][!is.na(df[[c]])])), integer(1))

  num_cols <- cols[is_num]
  # Continuous metrics vs low-cardinality numeric dimensions
  metric_cols <- num_cols[n_uniq[num_cols] > 8L]
  if (length(metric_cols) == 0L) metric_cols <- num_cols

  dim_cols <- cols[!is_num | (is_num & n_uniq <= 8L)]
  # Exclude pure unique IDs from categorical filters
  dim_cols <- dim_cols[n_uniq[dim_cols] < nrow(df) | n_uniq[dim_cols] <= 12L]

  list(
    metrics = metric_cols,
    dimensions = dim_cols,
    primary_metric = if (length(metric_cols) >= 1L) metric_cols[[1]] else NULL,
    secondary_metric = if (length(metric_cols) >= 2L) metric_cols[[2]] else if (length(metric_cols) == 1L) metric_cols[[1]] else NULL,
    primary_dim = if (length(dim_cols) >= 1L) dim_cols[[1]] else NULL
  )
}
