# `shiny-bridge`

**Two-way browser-to-agent bridge, live hot-reload, and automated data profiling for building interactive R Shiny + `bslib` dashboards alongside any AI coding assistant.**

[![R Shiny + bslib](https://img.shields.io/badge/R-Shiny%20%2B%20bslib%20%2B%20Plotly-2563eb?logo=r&logoColor=white)](https://shiny.posit.co/)
[![MCP Compatible](https://img.shields.io/badge/MCP-Stdio%20Server-0d9488)](https://modelcontextprotocol.io/)
[![Platforms](https://img.shields.io/badge/OS-macOS%20%7C%20Windows%20%7C%20Linux-475569)](#1-step-install)
[![Zero Dependencies](https://img.shields.io/badge/Node-Zero%20npm%20deps-16a34a)](#how-it-works-under-the-hood)

![shiny-bridge interactive dashboard overview](docs/assets/dashboard-overview.png)

---

## Why `shiny-bridge`?

Co-creating data visualizations with an AI agent usually breaks down in three places: the agent guesses column types blindly, small syntax typos crash your Shiny server, and you can't point at outliers or comment on a specific chart without describing everything in text.

`shiny-bridge` turns your browser dashboard into a **live shared canvas** between you and your AI assistant:

- **Auto-profiles your data first** — Reads CSV, TSV, RDS, RData, Parquet, SQLite, DuckDB, Excel, or built-in R datasets to detect types, dates, missingness, IQR outliers, and correlations before writing a single line of chart code.
- **Hot-reloads safely in ~500ms** — Edits to `app.R`, `R/*.R`, and `www/*` refresh your browser automatically without restarting R, while per-card error boundaries keep the rest of the app running if a chart throws an error.
- **Two-way browser-to-agent HUD** — Click **`Comment`** on any card, press **`Alt+A`** to inspect, or brush chart points / select table rows to send exact records and active filters straight back to your agent.
- **Works with any agent** — Ships with a native **Antigravity Plugin** (including an automatic `PreInvocation` context hook), a zero-dependency **Stdio MCP Server**, a universal `SKILL.md`, and a standalone CLI.

---

## 1-Step Install

> **Prerequisites:** [R](https://cran.r-project.org) and [Node.js](https://nodejs.org) (plus Git). No `sudo` or manual JSON/TOML editing required.

### Option A — Paste one line into your terminal

**macOS / Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/SklorGalore/shiny-bridge/main/install.sh | bash
```

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/SklorGalore/shiny-bridge/main/install.ps1 | iex
```

### Option B — Ask your AI assistant to install it for you
Paste this directly into **Antigravity**, **Claude Code**, or **Codex**:
> *"Install `https://github.com/SklorGalore/shiny-bridge` by running its one-line installer (`install.sh` on macOS/Linux or `install.ps1` on Windows), then build an interactive demo dashboard for `mtcars`."*

<details>
<summary>What does the installer do?</summary>

1. Clones (or updates) `shiny-bridge` in `~/.shiny-bridge-kit` (`%USERPROFILE%\.shiny-bridge-kit` on Windows).
2. Installs the core R dashboard packages (`shiny`, `bslib`, `plotly`, `ggplot2`, `reactable`, `jsonlite`, `bsicons`, `htmlwidgets`) into your writable user R library (`R_LIBS_USER`).
3. Puts `shiny-bridge` on your `PATH` (`~/.local/bin`).
4. Auto-detects installed AI assistants (**Antigravity**, **Claude Code**, **Codex**, **Cursor**) and connects their skill + MCP server automatically without overwriting existing settings.

</details>

Restart your AI assistant after installing, then just ask:
> *"Build me an interactive dashboard for `sales.csv`"*

---

## Visual Tour: Two-Way Collaboration

### 1. Select Data & Comment Directly on Any Card
Brush points on a `plotly` scatter plot or select rows in `reactable` — the bottom-right **Agent Bridge** pill immediately lights up with **`Pin Selection (N)`**, and clicking **`Comment`** on any card (or pressing **`Alt+A`**) opens an inline composer pre-tagged with that card's ID, R source file, active sidebar filters, and selected records:

![Targeting a card with selected rows and inline agent comment composer](docs/assets/card-comment-composer.png)

### 2. Instant Hot-Reload & Live Resolution Feed
Tell your agent *"apply my notes"* or *"explain the rows I selected"*. The agent reads your live state and feedback queue, updates `R/cards.R` (hot-reloading your browser in ~500ms), and marks each note resolved so your **Agent Feedback Queue** updates in real time:

![Live Agent Feedback Queue showing pending and resolved card notes](docs/assets/feedback-queue-resolved.png)

---

## Supported AI Assistants & Data Sources

### AI Assistants

| Assistant | Auto-Wired by Installer | Skill (`SKILL.md`) | MCP Tools (`shiny_bridge_*`) | Auto-Context on Turn Start |
| :--- | :---: | :---: | :---: | :---: |
| **Antigravity (`agy`)** | Yes (Plugin) | Automatic | Automatic | Yes (`PreInvocation` hook) |
| **Claude Code (`claude`)** | Yes | `~/.claude/skills/shiny-bridge` | Automatic (`claude mcp add` / `~/.claude.json`) | On tool call |
| **OpenAI Codex (`codex`)** | Yes | `~/.codex/skills/shiny-bridge` | Automatic (`codex mcp add` / `~/.codex/config.toml`) | On tool call |
| **Cursor** | Yes | `rules/AGENTS.md` | Automatic (`~/.cursor/mcp.json`) | On tool call |
| **Any CLI Agent (Aider, etc.)** | CLI on `PATH` | Readable Markdown | Use `shiny-bridge` CLI directly | Read `.shiny-bridge/` JSON |

### Data Formats Supported by `shiny-bridge profile`

| Format | Extensions / Examples | Requirement |
| :--- | :--- | :--- |
| Delimited text | `.csv`, `.tsv`, `.txt` | Base R (zero extra packages) |
| Native R data | `.rds`, `.RData`, `.rda`, `mtcars`, `ggplot2::diamonds` | Base R |
| JSON | `.json` | `jsonlite` (included in bootstrap) |
| Columnar / Arrow | `.parquet`, `.feather`, `.ipc` | Optional: `arrow` |
| Embedded SQL | `.sqlite`, `.db`, `.duckdb` | Optional: `DBI` + `RSQLite` / `duckdb` |
| Spreadsheets | `.xlsx`, `.xls` | Optional: `readxl` |

---

## How It Works Under the Hood

```mermaid
flowchart LR
    subgraph Browser["Browser (Shiny + bslib)"]
        Cards["shiny_bridge_card / value_box"]
        Widgets["Plotly Brushing & Reactable Rows"]
        HUD["Agent Bridge HUD (Alt+A / Pin / Queue)"]
    end

    subgraph Shiny["R Shiny Process (Scoped Hot-Reload)"]
        Bridge["R/_shiny_bridge.R"]
        App["app.R + R/data.R + R/cards.R"]
    end

    subgraph Protocol[".shiny-bridge/ (Agent-Agnostic State)"]
        State["state.json (Filters, Selections, Errors)"]
        Feedback["feedback.jsonl (Card Notes & Status)"]
        Profiles["profiles/*.json (Schemas & Blueprints)"]
    end

    subgraph Agents["Agent Adapters"]
        MCP["Stdio MCP Server"]
        CLI["shiny-bridge CLI"]
        Hook["Antigravity PreInvocation Hook"]
    end

    Cards <--> Bridge
    Widgets <--> Bridge
    HUD <--> Bridge
    App --> Cards
    App --> Widgets
    Bridge <--> State
    Bridge <--> Feedback
    Protocol <--> MCP
    Protocol <--> CLI
    Protocol <--> Hook
```

---

## Documentation Guides

- **[Getting Started Guide](docs/getting-started.md)** — Plain-English walkthrough from your first prompt to exploring, commenting, and sharing a finished Shiny dashboard.
- **[Architecture, Protocol & Troubleshooting](docs/architecture.md)** — Complete MCP tool reference, `.shiny-bridge/` JSON schemas, hot-reload details, and common fixes.
- **[Skill & Reference Patterns](skills/shiny-bridge/SKILL.md)** — Layout patterns for `bslib`, linked `plotly`/`ggplotly`/`reactable` recipes, and bridge conventions.

---

<details>
<summary><strong>Developer & Manual Setup (CLI reference, per-project installs, custom MCP configs)</strong></summary>

### Guided Setup from a Local Clone
```bash
git clone https://github.com/SklorGalore/shiny-bridge.git
cd shiny-bridge
./bin/shiny-bridge setup --dry-run   # preview without modifying files
./bin/shiny-bridge setup             # install R packages + connect detected agents
```

### CLI Reference
```bash
shiny-bridge setup [--dry-run] [--skip-r] [--fix-path]
shiny-bridge doctor [--json]
shiny-bridge bootstrap [--optional] [--json]
shiny-bridge profile <source> [--dir <app>] [--format md|json] [--table <name>]
shiny-bridge init <dir> [--title <t>] [--data <src>] [--force]
shiny-bridge validate [dir] [--json]
shiny-bridge serve [dir] [--port 4321] [--bg] [--open]
shiny-bridge status [dir] [--json]
shiny-bridge stop [dir] [--json]
shiny-bridge state [dir] [--json]
shiny-bridge feedback list [dir] [--status pending|all]
shiny-bridge feedback resolve [dir] (--id <id> | --all) [--note <msg>]
shiny-bridge feedback clear [dir]
shiny-bridge install [--target all|antigravity|claude|cursor|codex|bin] [--dry-run]
shiny-bridge mcp
```

### Manual Per-Agent Setup

- **Antigravity (project-local)**:
  ```bash
  mkdir -p /path/to/your-project/.agents/plugins
  ln -s /path/to/shiny-bridge /path/to/your-project/.agents/plugins/shiny-bridge
  ```
- **Claude Code**:
  ```bash
  ./bin/shiny-bridge install --target claude
  claude mcp add -s user shiny-bridge -- node /path/to/shiny-bridge/mcp/shiny-bridge-mcp-server.mjs
  ```
- **OpenAI Codex**:
  ```bash
  ./bin/shiny-bridge install --target codex
  codex mcp add shiny-bridge -- node /path/to/shiny-bridge/mcp/shiny-bridge-mcp-server.mjs
  ```
- **Cursor**: Run `./bin/shiny-bridge install --target cursor` for `.cursor/mcp.json` and `rules/AGENTS.md`.

### Running the Automated Test Suite
```bash
node ./tests/run_tests.mjs
```

</details>
