#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/SklorGalore/shiny-bridge.git"
INSTALL_DIR="${SHINY_BRIDGE_HOME:-$HOME/.shiny-bridge-kit}"

bold() { printf "\033[1m%s\033[0m\n" "$*"; }
info() { printf "  • %s\n" "$*"; }
ok()   { printf "  ✅ %s\n" "$*"; }
warn() { printf "  ⚠️  %s\n" "$*"; }
err()  { printf "  ❌ %s\n" "$*" >&2; }

bold ""
bold "✨ Installing shiny-bridge (Interactive R Dashboards + AI Agents)"
bold ""

# 1. Friendly prerequisite checks
missing=0
if ! command -v git >/dev/null 2>&1; then
  err "Git is not installed. On macOS, run: xcode-select --install"
  missing=1
fi
if ! command -v node >/dev/null 2>&1; then
  err "Node.js is not installed. Download it at https://nodejs.org (or run: brew install node)"
  missing=1
fi
if ! command -v Rscript >/dev/null 2>&1; then
  err "R is not installed. Download it at https://cran.r-project.org (or run: brew install --cask r)"
  missing=1
fi
if [ "$missing" -ne 0 ]; then
  echo ""
  err "Please install the missing requirement(s) above and re-run this installer."
  exit 1
fi
ok "Found Git, Node.js, and R."

# 2. Clone or update shiny-bridge
if [ -d "$INSTALL_DIR/.git" ]; then
  info "Updating existing installation in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" pull --ff-only --quiet || warn "Could not fast-forward update; continuing with local copy."
else
  info "Downloading shiny-bridge to $INSTALL_DIR..."
  git clone --depth 1 --quiet "$REPO_URL" "$INSTALL_DIR"
fi
ok "Files ready at $INSTALL_DIR"

# 3. Run automated guided setup (R packages + auto-detect AI assistants + PATH)
echo ""
"$INSTALL_DIR/bin/shiny-bridge" setup --fix-path "$@"
