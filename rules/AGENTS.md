# r-dash Workspace Rules

When building or editing an R Shiny + `bslib` dashboard managed by `r-dash`:

1. **Profile Before Plotting**: Always profile unknown datasets first via `rdash_profile_data` (or `rdash profile <source>`) to confirm real column names, types, cardinalities, missingness, and outliers before writing chart code.
2. **Keep App Structure Modular**:
   - Put data loading & cleaning in `R/data.R` (preserving `rdash_with_row_keys()` so `plotly` brushing maps back to rows reliably).
   - Put card UI builders & chart rendering functions in `R/cards.R`.
   - Keep `app.R` focused on `bslib::page_sidebar` / `page_navbar` layout and reactive wiring.
   - Do not remove `R/_rdash_bridge.R`, `rdash_bridge_ui()`, or `rdash_bridge_server()`.
3. **Preserve Two-Way Bridge Hooks**:
   - Wrap cards in `rdash_card(id = "...", title = "...", source_hint = "R/cards.R", ...)` and KPI tiles in `rdash_value_box(...)` so the user can inspect and comment on any widget in the browser.
   - Wrap `plotly` / `reactable` / UI render bodies in `rdash_safe_plotly(bridge, card_id, ...)` / `rdash_safe_reactable(...)` / `rdash_safe_ui(...)` so runtime errors stay isolated and visible instead of crashing the live preview.
   - Register interactive charts with `bridge$register_plotly(widget_id, data_reactive, source_id = widget_id)` and include `key = ~.rdash_row_id` + `plotly::event_register(..., "plotly_selected")`.
4. **Validate Before Reloading**: Run `rdash_validate` (or `rdash validate <dir>`) after editing `.R` files so syntax or load errors are caught immediately.
5. **Close the Feedback Loop**: Whenever you address a user annotation or pinned selection from `.rdash/feedback.jsonl`, call `rdash_resolve_feedback` (or `rdash feedback resolve`) with a short `note` so the browser HUD updates to `resolved`.
