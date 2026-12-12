# `r-dash` — Interactive R Dashboard Co-Creation Kit

Make building and iterating on **R Shiny + `bslib` + `plotly` / `ggplot2` / `reactable`** data visualization dashboards fast, resilient, and genuinely two-way alongside **any coding agent**.

## What It Gives You

1. **Automated Data Profiling (`rdash profile`)** — Inspects `.csv`, `.tsv`, `.rds`, `.RData`, `.parquet`, `.sqlite`, `.duckdb`, `.xlsx`, or built-in R datasets (`mtcars`, `ggplot2::diamonds`) into compact schemas, quantiles, outlier counts, correlations, and recommended Shiny dashboard blueprints. Works on pure base R out of the box.
2. **Live Hot-Reload Preview (`rdash serve`)** — Runs Shiny with a scoped `shiny.autoreload` watcher so edits to `app.R`, `R/*.R`, and `www/*` hot-reload the browser in ~500ms without `.rdash/` state files causing reload loops, paired with `rdash validate` and per-card error boundaries.
3. **Two-Way Browser-to-Agent Bridge (`R/_rdash_bridge.R` + Agent HUD)** — Every scaffolded dashboard includes a collapsible bottom-right **Agent Bridge** HUD:
   - **Inspect & Comment (`Alt+A` or card `Comment` button)**: Click any `rdash_card()` or `rdash_value_box()` to leave a targeted annotation with current filters attached.
   - **Live Data Selection Capture**: Brush/lasso points on `plotly` charts or select rows in `reactable` tables to sync exact records into `.rdash/state.json` (and optionally click **Pin Selection**).
   - **Live Resolution Status**: When your agent marks feedback resolved, the browser HUD updates in real time.
4. **Agent-Agnostic + Everything** — Works via:
   - Universal CLI (`./bin/rdash`) & `.rdash/` JSON/JSONL workspace protocol
   - Zero-dependency Stdio MCP Server (`./mcp/rdash-mcp-server.mjs`)
   - Native Antigravity Plugin (`plugin.json`, `mcp_config.json`, `hooks.json` with a fast `PreInvocation` context-injection hook, `rules/AGENTS.md`, and `skills/r-dash/SKILL.md`)
   - Open `SKILL.md` compatible with Claude Code, Codex, Cursor, etc.

## Quickstart

```bash
# 1. Check R setup & install core R dashboard packages into R_LIBS_USER (no sudo)
./bin/rdash doctor
./bin/rdash bootstrap

# 2. Profile any dataset (CSV, RDS, Parquet, SQLite, or built-in R dataset)
./bin/rdash profile mtcars

# 3. Scaffold a hot-reloading dashboard wired with the Agent Bridge
./bin/rdash init ./demo-dash --title "Motor Trend Explorer" --data mtcars

# 4. Validate & start live hot-reloading Shiny server
./bin/rdash validate ./demo-dash
./bin/rdash serve ./demo-dash --bg --port 4321

# 5. Read live browser filters, brushed points, and user card comments
./bin/rdash state ./demo-dash
./bin/rdash feedback list ./demo-dash
./bin/rdash feedback resolve ./demo-dash --all --note "Updated chart per feedback"

# 6. Stop background server
./bin/rdash stop ./demo-dash
```

## Connecting Your Agent

First, optionally expose the `rdash` CLI globally on your `PATH` (if `~/.local/bin` is in your `PATH`):

```bash
./bin/rdash install --target bin
```

Preview any integration step before modifying symlinks with `./bin/rdash install --dry-run`.

---

### Antigravity (`agy`)

`r-dash` ships as a complete native Antigravity plugin (`plugin.json`, `mcp_config.json`, `hooks.json`, `rules/AGENTS.md`, and `skills/r-dash/SKILL.md`).

- **Global install (all projects):**
  ```bash
  ./bin/rdash install --target antigravity
  ```
  This symlinks this repo to `~/.gemini/config/plugins/r-dash`.
- **Project-local install:**
  ```bash
  mkdir -p /path/to/your-project/.agents/plugins
  ln -s /Users/skylarc/scripts/r-dash-skill /path/to/your-project/.agents/plugins/r-dash
  ```
- **Start a new session** — Antigravity automatically enables:
  - All 8 `rdash_*` MCP tools
  - The `r-dash` skill and workspace rules
  - The `PreInvocation` live-bridge hook, which automatically surfaces new browser card comments, brushed chart points, and render errors at the start of every turn

---

### Claude Code (`claude`)

1. **Install the skill** (symlinks `skills/r-dash` to `~/.claude/skills/r-dash`):
   ```bash
   ./bin/rdash install --target claude
   ```
   *(For a single project instead, symlink `skills/r-dash` to `<project>/.claude/skills/r-dash`.)*
2. **Connect the MCP server** using the CLI:
   ```bash
   claude mcp add r-dash -- node /Users/skylarc/scripts/r-dash-skill/mcp/rdash-mcp-server.mjs
   ```
   Or add it to your project's `.mcp.json` (or `~/.claude.json`):
   ```json
   {
     "mcpServers": {
       "r-dash": {
         "command": "node",
         "args": ["/Users/skylarc/scripts/r-dash-skill/mcp/rdash-mcp-server.mjs"]
       }
     }
   }
   ```
3. **Optional rules**: Import `rules/AGENTS.md` in your project's `CLAUDE.md` (`@/Users/skylarc/scripts/r-dash-skill/rules/AGENTS.md`).

---

### OpenAI Codex (`codex`)

1. **Install the skill** (symlinks `skills/r-dash` to `~/.codex/skills/r-dash`):
   ```bash
   ./bin/rdash install --target codex
   ```
   *(For a single project instead, symlink `skills/r-dash` to `<project>/.agents/skills/r-dash`.)*
2. **Connect the MCP server** using the CLI:
   ```bash
   codex mcp add r-dash -- node /Users/skylarc/scripts/r-dash-skill/mcp/rdash-mcp-server.mjs
   ```
   Or add it to `~/.codex/config.toml`:
   ```toml
   [mcp_servers.r-dash]
   command = "node"
   args = ["/Users/skylarc/scripts/r-dash-skill/mcp/rdash-mcp-server.mjs"]
   ```
3. **Optional rules**: Codex automatically reads `AGENTS.md` files — copy or symlink `rules/AGENTS.md` into your dashboard directory (or `~/.codex/AGENTS.md`).

---

### Cursor & Any Other Agent

- **Cursor**: Run `./bin/rdash install --target cursor` for the `.cursor/mcp.json` snippet and `rules/AGENTS.md` path.
- **Any CLI-capable agent (zero setup)**: Point your agent at `./bin/rdash` (or `rdash` on `PATH`). Every feature works through CLI commands and the `.rdash/` JSON/JSONL files.

---

## How the Live Collaboration Loop Works

1. **Launch**: Ask your agent (or run locally) to profile your dataset, scaffold a dashboard (`rdash init`), and start the hot-reloading server (`rdash serve --bg --port 4321`).
2. **Interact in the browser** (`http://127.0.0.1:4321`):
   - Brush/lasso points on any `plotly` chart or select rows in `reactable` — live filters and selected records sync automatically to `.rdash/state.json`.
   - Click **Comment** on any card, toggle **Inspect (`Alt+A`)**, or click **Pin Selection** in the bottom-right **Agent Bridge** pill — appends your targeted note to `.rdash/feedback.jsonl`.
3. **Iterate with the agent**: Send a prompt from the dashboard workspace (or its parent directory) such as *"address my card comments"* or *"investigate the points I brushed"*.
   - In **Antigravity**, the `PreInvocation` hook alerts the agent automatically on turn start.
   - In **Claude Code**, **Codex**, or any other agent, the agent reads your notes and brushed rows via `rdash_list_feedback` / `rdash_get_live_state` (or `rdash feedback list` / `rdash state`), edits `R/cards.R` or `R/data.R` (hot-reloading the browser in ~500ms), and marks notes resolved so the browser HUD updates to **Resolved**.

## Running Tests

```bash
node ./tests/run_tests.mjs
```
