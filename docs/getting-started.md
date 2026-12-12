# Getting Started with `shiny-bridge`

This guide walks through creating, exploring, and iterating on your first interactive R dashboard — no Shiny or terminal expertise required.

---

## Step 1: Install Once

Run the one-line installer for your operating system:

- **macOS / Linux (Terminal):**
  ```bash
  curl -fsSL https://raw.githubusercontent.com/SklorGalore/shiny-bridge/main/install.sh | bash
  ```
- **Windows (PowerShell):**
  ```powershell
  irm https://raw.githubusercontent.com/SklorGalore/shiny-bridge/main/install.ps1 | iex
  ```

When it finishes, **restart your AI assistant** (Antigravity, Claude Code, Codex, or Cursor) so it loads the newly connected `shiny-bridge` tools.

---

## Step 2: Start Your First Dashboard

Open your AI assistant in the folder containing your data file (e.g., `sales.csv`, `survey.rds`, `metrics.parquet`) and ask:

> *"Build me an interactive dashboard for `sales.csv` focusing on revenue trends and regional outliers."*

Or, to try it without your own file:

> *"Create a demo dashboard for `mtcars` using shiny-bridge and launch it."*

Your assistant will:
1. Profile your dataset to learn its exact columns, data types, missing values, and outlier ranges.
2. Create a clean dashboard folder (`app.R`, `R/data.R`, `R/cards.R`).
3. Start a local hot-reloading Shiny server and give you a link such as `http://127.0.0.1:4321`.

---

## Step 3: Explore Side-by-Side in Your Browser

Open the `http://127.0.0.1:4321` link next to your AI chat window.

![Motor Trend Explorer overview](assets/dashboard-overview.png)

Everything on the page is interactive:
- **Left sidebar**: Change X/Y metrics, group colors, categorical filters, or slider ranges.
- **Charts**: Hover for tooltips, click legend items to toggle series, or drag a box/lasso to brush points.
- **Detail table**: Search globally, filter individual columns, or check rows to highlight specific records.

---

## Step 4: Send Visual Feedback to Your AI Assistant

Whenever you spot something interesting or want to change a chart, you don't need to describe column names or row IDs by hand:

1. **Comment on a specific card**:
   - Click **`Comment`** in the top-right corner of any card, **or**
   - Press **`Alt+A`** (or click **`Inspect`** in the bottom-right pill) and click any card or KPI tile.
   - Type what you want changed (e.g., *"Add a loess trendline and label the top 3 outliers"*) and press **`Cmd+Enter`** / **`Ctrl+Enter`**.
2. **Pin brushed points or selected table rows**:
   - Drag a selection box on a `plotly` chart or check rows in the table.
   - A teal **`Pin Selection (N)`** button appears in the bottom-right **Agent Bridge** pill. Click it to attach a question about those exact records, or simply leave them selected and refer to them in chat.

![Card comment composer with 3 selected rows attached](assets/card-comment-composer.png)

---

## Step 5: Let the Agent Apply Changes (Live Hot-Reload)

Back in your AI assistant, say something simple like:
> *"Apply my comments"* or *"What's going on with the rows I selected?"*

The agent reads your exact card comments, active sidebar filters, and selected records, edits `R/cards.R` or `R/data.R`, validates that there are no R syntax errors, and marks your notes resolved.

- Your browser **refreshes automatically within ~500ms** — no restarting Shiny.
- Click **`Queue`** in the bottom-right pill to see your notes flip from amber **`PENDING`** to green **`RESOLVED`** with the agent's summary.

![Agent Feedback Queue showing resolved and pending notes](assets/feedback-queue-resolved.png)

---

## Step 6: Share or Deploy Your Finished Dashboard

Every dashboard created by `shiny-bridge` is just clean, standard **R Shiny + `bslib`** code (`app.R`, `R/data.R`, `R/cards.R`). When you're finished iterating, you can commit the folder to Git, share it with colleagues, or deploy it to [shinyapps.io](https://www.shinyapps.io/), Posit Connect, or any Shiny Server.
