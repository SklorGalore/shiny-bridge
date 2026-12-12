---
name: r-dash
description: >-
  Co-create interactive R data visualization dashboards (Shiny + bslib + plotly + ggplot2 + reactable)
  with live hot-reload, automated dataset profiling, and a two-way browser-to-agent feedback bridge.
  Use this skill whenever the user asks to build, explore, visualize, or iterate on an R dashboard or
  inspect datasets interactively in a browser alongside the agent.
---

# `r-dash` — Interactive R Dashboard Co-Creation Workflow

Use `r-dash` to build modern, live-reloading R Shiny + `bslib` dashboards where both you and the user collaborate in real time: you edit modular R code with instant hot-reload, while the user brushes points, selects table rows, adjusts filters, and comments directly on cards from their browser.

You can use either the **MCP tools** (`rdash_*`) if connected, or the **agent-agnostic CLI** (`rdash ...` / `./bin/rdash ...`) — both operate on the exact same `.rdash/` workspace state.

## Standard Workflow

### 1. Check Environment Readiness
- Call `rdash_doctor` (or run `rdash doctor`).
- If core packages (`shiny`, `bslib`, `plotly`, `ggplot2`, `reactable`, `jsonlite`, `bsicons`, `htmlwidgets`) are missing, run `rdash_doctor` with `install_missing: true` (or `rdash bootstrap`) to install them into the user's writable `R_LIBS_USER` library without sudo.

### 2. Profile the Dataset First
- Call `rdash_profile_data` (or `rdash profile <path-or-r-dataset>`) before designing charts.
- Inspect the returned semantic roles (`metric`, `dimension`, `temporal`, `id`), missing rates, IQR outliers, top correlations, and recommended dashboard blueprint.
- Propose 2–4 concrete KPIs, filters, and linked charts tailored to the real data.

### 3. Scaffold & Launch Live Hot-Reload Preview
- Scaffold the dashboard:
  - MCP: `rdash_init_dashboard({ app_dir: "./my-dash", title: "...", data: "<source>" })`
  - CLI: `rdash init ./my-dash --title "..." --data "<source>"`
- Validate and launch in the background with scoped hot-reload (`shiny.autoreload = TRUE`):
  - MCP: `rdash_validate({ app_dir: "./my-dash" })` then `rdash_serve({ action: "start", app_dir: "./my-dash", port: 4321 })`
  - CLI: `rdash validate ./my-dash && rdash serve ./my-dash --bg --port 4321`
- Share the clickable `http://127.0.0.1:4321` URL with the user and remind them they can brush charts, click table rows, or click **Comment** / press `Alt+A` in the bottom-right **Agent Bridge** HUD.

### 4. Iterate Two-Way with Browser Context
- Before making follow-up edits — or whenever the user refers to "these points", "my selection", or "my comments" — inspect:
  - `rdash_list_feedback` / `rdash feedback list <dir>` (card-targeted comments, pinned selections, flagged errors)
  - `rdash_get_live_state` / `rdash state <dir>` (active sidebar filters, live brushed `plotly` rows, selected `reactable` rows, and card error boundaries)
- Edit `R/data.R`, `R/cards.R`, or `app.R` directly. Shiny hot-reloads the browser automatically within ~500ms!
- Run `rdash_validate` / `rdash validate <dir>` right after editing to verify zero parse or load errors.
- Mark addressed browser notes resolved via `rdash_resolve_feedback` (`id` or `all: true`, plus a concise `note`) so the user immediately sees the green **Resolved** update in their dashboard HUD.

## References (Read on Demand)
- Modern `bslib` layouts, value boxes, navbars, and theming: [bslib-patterns.md](./references/bslib-patterns.md)
- Key-linked `plotly` brushing, `ggplotly()`, and `reactable` selection: [interactive-charts.md](./references/interactive-charts.md)
- `.rdash/` file protocol schemas (`state.json`, `feedback.jsonl`, `server.json`): [bridge-protocol.md](./references/bridge-protocol.md)
