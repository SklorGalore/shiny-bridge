# Modern `bslib` Dashboard Patterns for `shiny-bridge`

## Layout Primitives

- **Single-page explorer**: `bslib::page_sidebar(title = ..., sidebar = bslib::sidebar(...), ...)`
- **Multi-view dashboard**: `bslib::page_navbar(title = ..., sidebar = bslib::sidebar(...), bslib::nav_panel("Overview", ...), bslib::nav_panel("Deep Dive", ...))`
- **Responsive grids**: `bslib::layout_columns(col_widths = c(4, 4, 4), ...)` or `bslib::layout_column_wrap(width = "320px", ...)`
- **Theming**: `bslib::bs_theme(version = 5, preset = "shiny", primary = "#2563eb")` (or Bootswatch presets like `"zephyr"`, `"flatly"`, `"darkly"`, `"cosmo"`).

## Always Wrap Cards with `shiny_bridge_*` Helpers

Using `shiny_bridge_card()` and `shiny_bridge_value_box()` instead of raw `bslib::card()` preserves `data-shiny-bridge-id` targeting and the header **Comment** button:

```r
shiny_bridge_card(
  id = "revenue_by_region",
  title = "Revenue by Region",
  source_hint = "R/cards.R",
  full_screen = TRUE,
  plotly::plotlyOutput("rev_region_plot", height = "380px")
)

shiny_bridge_value_box(
  id = "kpi_total_rev",
  title = "Total Revenue",
  value = shiny::textOutput("kpi_rev_text", inline = TRUE),
  showcase = bsicons::bs_icon("currency-dollar"),
  theme = "primary",
  source_hint = "R/cards.R"
)
```

## Safe Error Boundaries

Never let a single chart or transformation crash the entire Shiny session while iterating:

- For Plotly outputs: `shiny_bridge_safe_plotly(bridge, "card_id", { ... })`
- For Reactable outputs: `shiny_bridge_safe_reactable(bridge, "card_id", { ... })`
- For `renderUI` outputs: `shiny_bridge_safe_ui(bridge, "card_id", { ... })`

If an error occurs, the card displays the traceback inline with a **Send Error to Agent** button and logs the error into `.shiny-bridge/state.json`.
