# `.shiny-bridge/` Workspace Protocol Specification

Every `shiny-bridge` dashboard stores agent-readable runtime artifacts inside `<app_dir>/.shiny-bridge/`. This filesystem protocol is completely agent-agnostic — any coding agent, CLI script, or MCP server can read and update it.

## Files

| File | Writer | Purpose |
| :--- | :--- | :--- |
| `.shiny-bridge/server.json` | `r/serve_app.R` | Active Shiny server `pid`, `host`, `port`, `url`, `started_at`, `autoreload`. Removed on clean exit. |
| `.shiny-bridge/server.log` | `shiny-bridge serve --bg` | Combined stdout/stderr from the running Shiny process. |
| `.shiny-bridge/state.json` | `R/_shiny_bridge.R` | Atomically updated live browser snapshot (debounced 350ms): active sidebar inputs, brushed `plotly` points, selected `reactable` rows, and caught card render errors. |
| `.shiny-bridge/feedback.jsonl` | Browser HUD (`append`) & Agent (`resolve`) | Append-only JSON Lines queue of user comments on cards, pinned data selections, and flagged errors. |
| `.shiny-bridge/profiles/*.json` | `r/profile_data.R` | Full statistical profiles and recommended dashboard blueprints for datasets. |

## `state.json` Schema

```json
{
  "updated_at": "2026-12-11T20:15:00Z",
  "session_token": "a1b2c3d4e5f6",
  "app_dir": "/path/to/my-dash",
  "url": "http://127.0.0.1:4321",
  "active_inputs": {
    "x_metric": "wt",
    "y_metric": "mpg",
    "group_dim": "cyl",
    "filter_dim": ["4", "6", "8"],
    "filter_range": [10, 34]
  },
  "selections": {
    "scatter_plot": {
      "widget_id": "scatter_plot",
      "event_type": "plotly_selected",
      "updated_at": "2026-12-11T20:14:58Z",
      "row_count": 4,
      "keys": ["15", "16", "17", "24"],
      "sample_rows": [{ "record_name": "Cadillac Fleetwood", "mpg": 10.4, "wt": 5.25 }]
    }
  },
  "errors": {}
}
```

## `feedback.jsonl` Record Schema

```json
{
  "id": "fb_1765501200_4821",
  "timestamp": "2026-12-11T20:15:00Z",
  "status": "pending",
  "type": "card_comment",
  "card_id": "primary_scatter",
  "card_title": "Interactive Relationship Explorer",
  "source_hint": "R/cards.R",
  "message": "Add a loess trendline and label the top 3 outliers",
  "active_inputs": { "x_metric": "wt", "y_metric": "mpg" },
  "selections": {},
  "resolved_at": "2026-12-11T20:16:10Z",
  "resolution_note": "Added geom_smooth loess overlay and outlier annotations."
}
```
