# Interactive Charts & Two-Way Selection Capture

## 1. Native `plotly::plot_ly()` with Brushing

Always pass `key = ~.shiny_bridge_row_id`, a unique `source` matching the `plotlyOutput` ID, `dragmode = "select"` (or `"lasso"`), and `event_register("plotly_selected")`:

```r
p <- plotly::plot_ly(
  data = df,
  x = ~wt,
  y = ~mpg,
  color = ~factor(cyl),
  key = ~.shiny_bridge_row_id,
  source = "scatter_plot",
  type = "scatter",
  mode = "markers"
) |>
  plotly::layout(dragmode = "select") |>
  plotly::event_register("plotly_selected") |>
  plotly::event_register("plotly_click")
```

Then register it once in `server`:
```r
bridge$register_plotly("scatter_plot", filtered_data, source_id = "scatter_plot")
```

## 2. Converting `ggplot2` via `plotly::ggplotly()`

To preserve exact row mapping with `ggplot2`, map `key = .shiny_bridge_row_id` inside `aes()` (suppressing the harmless unknown aesthetic warning) and set `source`:

```r
g <- suppressWarnings(
  ggplot2::ggplot(df, ggplot2::aes(x = wt, y = mpg, color = factor(cyl), key = .shiny_bridge_row_id)) +
    ggplot2::geom_point(size = 2.6, alpha = 0.85) +
    ggplot2::theme_minimal(base_size = 13)
)

plotly::ggplotly(g, source = "gg_scatter") |>
  plotly::layout(dragmode = "select") |>
  plotly::event_register("plotly_selected") |>
  plotly::event_register("plotly_click")
```

## 3. Linked `reactable` Row Selection

Enable multi-row selection in `reactable::reactable()` and register with the bridge:

```r
output$detail_table <- reactable::renderReactable({
  shiny_bridge_safe_reactable(bridge, "detail_table", {
    df <- filtered_data()
    reactable::reactable(
      df[, setdiff(names(df), ".shiny_bridge_row_id"), drop = FALSE],
      searchable = TRUE,
      filterable = TRUE,
      selection = "multiple",
      onClick = "select"
    )
  })
})

bridge$register_reactable("detail_table", filtered_data)
```

Whenever the user brushes chart points or checks table rows, `.shiny-bridge/state.json` automatically receives `row_count`, `keys`, and `sample_rows` (up to 40 rows), and the browser HUD displays a **Pin Selection (N)** button.
