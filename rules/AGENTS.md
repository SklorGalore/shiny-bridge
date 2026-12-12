# shiny-bridge Workspace Rules

When building or editing an R Shiny + `bslib` dashboard managed by `shiny-bridge`:

1. **Profile Before Plotting**: Always profile unknown datasets first via `shiny_bridge_profile_data` (or `shiny-bridge profile <source>`) to confirm real column names, types, cardinalities, missingness, and outliers before writing chart code.
2. **Keep App Structure Modular**:
   - Put data loading & cleaning in `R/data.R` (preserving `shiny_bridge_with_row_keys()` so `plotly` brushing maps back to rows reliably).
   - Put card UI builders & chart rendering functions in `R/cards.R`.
   - Keep `app.R` focused on `bslib::page_sidebar` / `page_navbar` layout and reactive wiring.
   - Do not remove `R/_shiny_bridge.R`, `shiny_bridge_ui()`, or `shiny_bridge_server()`.
3. **Preserve Two-Way Bridge Hooks**:
   - Wrap cards in `shiny_bridge_card(id = "...", title = "...", source_hint = "R/cards.R", ...)` and KPI tiles in `shiny_bridge_value_box(...)` so the user can inspect and comment on any widget in the browser.
   - Wrap `plotly` / `reactable` / UI render bodies in `shiny_bridge_safe_plotly(bridge, card_id, ...)` / `shiny_bridge_safe_reactable(...)` / `shiny_bridge_safe_ui(...)` so runtime errors stay isolated and visible instead of crashing the live preview.
   - Register interactive charts with `bridge$register_plotly(widget_id, data_reactive, source_id = widget_id)` and include `key = ~.shiny_bridge_row_id` + `plotly::event_register(..., "plotly_selected")`.
4. **Validate Before Reloading**: Run `shiny_bridge_validate` (or `shiny-bridge validate <dir>`) after editing `.R` files so syntax or load errors are caught immediately.
5. **Close the Feedback Loop**: Whenever you address a user annotation or pinned selection from `.shiny-bridge/feedback.jsonl`, call `shiny_bridge_resolve_feedback` (or `shiny-bridge feedback resolve`) with a short `note` so the browser HUD updates to `resolved`.
