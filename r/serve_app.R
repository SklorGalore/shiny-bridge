#!/usr/bin/env Rscript

# Hot-Reloading Shiny Dev Runner for shiny-bridge
initial_args <- commandArgs(trailingOnly = FALSE)
file_arg <- grep("^--file=", initial_args, value = TRUE)
script_dir <- if (length(file_arg) > 0) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else getwd()
source(file.path(script_dir, "_common.R"))

shiny_bridge_ensure_libpaths(create = FALSE)
opts <- shiny_bridge_parse_cli_args()

app_dir <- if (!is.null(opts$dir)) opts$dir else if (length(opts$positional) >= 1L) opts$positional[[1]] else getwd()
port <- if (!is.null(opts$port)) as.integer(opts$port) else 4321L
host <- if (!is.null(opts$host)) opts$host else "127.0.0.1"
open_browser <- isTRUE(opts$open) || identical(opts$open, "true")

if (!dir.exists(app_dir)) {
  stop(sprintf("Dashboard directory not found: %s", app_dir))
}
app_dir <- normalizePath(app_dir)

if (!requireNamespace("shiny", quietly = TRUE)) {
  stop("Package 'shiny' is not installed. Run `shiny-bridge bootstrap` first.")
}

bridge_dir <- file.path(app_dir, ".shiny-bridge")
dir.create(bridge_dir, recursive = TRUE, showWarnings = FALSE)

server_info_path <- file.path(bridge_dir, "server.json")
url <- sprintf("http://%s:%d", host, port)

server_info <- list(
  pid = Sys.getpid(),
  host = host,
  port = port,
  url = url,
  app_dir = app_dir,
  started_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
  autoreload = TRUE
)
writeLines(shiny_bridge_to_json(server_info, pretty = TRUE), server_info_path, useBytes = TRUE)

on.exit({
  if (file.exists(server_info_path)) {
    unlink(server_info_path)
  }
}, add = TRUE)

# Scoped autoreload pattern: watches R code & www assets, explicitly ignores .shiny-bridge/* state files!
options(
  shiny.autoreload = TRUE,
  shiny.autoreload.interval = 500,
  shiny.autoreload.pattern = "^(app\\.[Rr]|global\\.[Rr]|ui\\.[Rr]|server\\.[Rr]|R/.*\\.[Rr]|www/.*\\.(js|css|html?))$"
)

Sys.setenv(SHINY_BRIDGE_APP_DIR = app_dir, SHINY_BRIDGE_SERVER_URL = url)

cat(sprintf("[shiny-bridge] Serving %s at %s (PID %d, live hot-reload active)\n", app_dir, url, Sys.getpid()))
flush.console()

shiny::runApp(
  appDir = app_dir,
  port = port,
  host = host,
  launch.browser = open_browser
)
