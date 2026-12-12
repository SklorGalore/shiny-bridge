# `shiny-bridge` — Build Interactive R Dashboards Together with AI

Build and iterate on **R Shiny + `bslib` + `plotly` / `ggplot2` / `reactable`** dashboards side-by-side with **Antigravity**, **Claude Code**, **Codex**, or **Cursor** — without manually wiring JSON configs or restarting your browser on every edit.

---

## 1-Step Install (No Manual Config Needed)

> **Requirements:** [R](https://cran.r-project.org) and [Node.js](https://nodejs.org) installed on your Mac, Windows, or Linux machine.

### Option A — Paste one line into your terminal

**macOS / Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/SklorGalore/shiny-bridge/main/install.sh | bash
```

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/SklorGalore/shiny-bridge/main/install.ps1 | iex
```

### Option B — Don't want to use Terminal? Just ask your AI assistant
Paste this directly into **Antigravity**, **Claude Code**, or **Codex**:
> *"Install `https://github.com/SklorGalore/shiny-bridge` for me by running its one-line installer (`install.sh` on macOS/Linux or `install.ps1` on Windows), then build an interactive demo dashboard for `mtcars`."*

### What the installer does automatically
1. Downloads `shiny-bridge` into `~/.shiny-bridge-kit`
2. Installs the required R packages (`shiny`, `bslib`, `plotly`, `ggplot2`, `reactable`, `jsonlite`, `bsicons`, `htmlwidgets`) into your user R library (no admin password needed)
3. Auto-detects whichever AI assistants you use (**Antigravity**, **Claude Code**, **Codex**, **Cursor**) and connects the skill + MCP tools for you automatically

After it finishes, **restart your AI assistant** and simply ask:
> *"Build me an interactive dashboard for `sales.csv`"* (or `mtcars` to try it out!)

---

## How It Feels to Use

1. **Ask your AI to build a dashboard** — It profiles your CSV / RDS / Parquet / SQLite / R dataset first so it knows real column names, date ranges, missing values, and outliers, then opens a live dashboard at `http://127.0.0.1:4321`.
2. **Explore & mark up the dashboard in your browser**:
   - **Comment on any chart or KPI card**: Click **`Comment`** on a card header — or press **`Alt+A`** (`Inspect` mode) and click any card — to tell your AI what to change (*"Switch Y to log scale and add a trendline"*).
   - **Brush outliers or select table rows**: Drag a box/lasso on any `plotly` chart or click rows in `reactable`, then click **`Pin Selection`** in the bottom-right **Agent Bridge** pill (or just ask in chat *"Why are these selected points so high?"*).
   - **Never lose your session to a bug**: If an edit causes a chart error, only that card shows an error box with a 1-click **`Send Error to Agent`** button.
3. **Watch it update live**: Tell your AI *"apply my notes"*. It reads your card comments, active filters, and brushed data points, edits the R code, and your browser **hot-reloads in ~500ms** while flipping your notes to green **`RESOLVED`**.

---

## What's Inside

- **Automated Data Profiler (`shiny-bridge profile`)** — Inspects `.csv`, `.tsv`, `.rds`, `.RData`, `.parquet`, `.sqlite`, `.duckdb`, `.xlsx`, and built-in R datasets into schemas, quantiles, outliers, correlations, and chart blueprints.
- **Scoped Live Hot-Reload (`shiny-bridge serve`)** — Watches `app.R`, `R/*.R`, and `www/*` while ignoring `.shiny-bridge/` runtime state so live updates never cause reload loops.
- **Two-Way Browser-to-Agent Bridge (`R/_shiny_bridge.R` + Agent HUD)** — Syncs active filters, brushed chart points, selected table rows, and card comments via `.shiny-bridge/state.json` and `.shiny-bridge/feedback.jsonl`.
- **Works with Any Agent** — Ships as a native **Antigravity Plugin** (with a `PreInvocation` live-context hook), a zero-dependency **Stdio MCP Server**, a universal `SKILL.md`, and a standalone CLI.

---

<details>
<summary><strong>Developer & Manual Setup (CLI commands, per-project installs, custom MCP configs)</strong></summary>

### Already cloned the repo?
Run the guided setup from inside the repo (use `--dry-run` to preview without changing any files):
```bash
./bin/shiny-bridge setup
./bin/shiny-bridge setup --dry-run
```

### CLI Quickstart
```bash
# Check R setup & install core R dashboard packages into R_LIBS_USER
./bin/shiny-bridge doctor
./bin/shiny-bridge bootstrap

# Profile any dataset (CSV, RDS, Parquet, SQLite, or built-in R dataset)
./bin/shiny-bridge profile mtcars

# Scaffold, validate & launch a hot-reloading dashboard
./bin/shiny-bridge init ./demo-dash --title "Motor Trend Explorer" --data mtcars
./bin/shiny-bridge validate ./demo-dash
./bin/shiny-bridge serve ./demo-dash --bg --port 4321

# Read live browser filters, brushed points, and user card comments
./bin/shiny-bridge state ./demo-dash
./bin/shiny-bridge feedback list ./demo-dash
./bin/shiny-bridge feedback resolve ./demo-dash --all --note "Updated chart per feedback"

# Stop background server
./bin/shiny-bridge stop ./demo-dash
```

### Manual Per-Agent Setup

#### Antigravity (`agy`)
- **Global**: `./bin/shiny-bridge install --target antigravity` (symlinks to `~/.gemini/config/plugins/shiny-bridge`)
- **Project-local**:
  ```bash
  mkdir -p /path/to/your-project/.agents/plugins
  ln -s /path/to/shiny-bridge /path/to/your-project/.agents/plugins/shiny-bridge
  ```

#### Claude Code (`claude`)
```bash
./bin/shiny-bridge install --target claude
claude mcp add -s user shiny-bridge -- node /path/to/shiny-bridge/mcp/shiny-bridge-mcp-server.mjs
```
Or add to `.mcp.json` / `~/.claude.json`:
```json
{
  "mcpServers": {
    "shiny-bridge": {
      "command": "node",
      "args": ["/path/to/shiny-bridge/mcp/shiny-bridge-mcp-server.mjs"]
    }
  }
}
```

#### OpenAI Codex (`codex`)
```bash
./bin/shiny-bridge install --target codex
codex mcp add shiny-bridge -- node /path/to/shiny-bridge/mcp/shiny-bridge-mcp-server.mjs
```
Or add to `~/.codex/config.toml`:
```toml
[mcp_servers.shiny-bridge]
command = "node"
args = ["/path/to/shiny-bridge/mcp/shiny-bridge-mcp-server.mjs"]
```

#### Cursor
Run `./bin/shiny-bridge install --target cursor` to print the `.cursor/mcp.json` snippet and `rules/AGENTS.md` path.

### Running Tests
```bash
node ./tests/run_tests.mjs
```

</details>
