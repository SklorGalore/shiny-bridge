#!/usr/bin/env Rscript

# Static Parse + Startup Smoke Validator for shiny-bridge Shiny apps
initial_args <- commandArgs(trailingOnly = FALSE)
file_arg <- grep("^--file=", initial_args, value = TRUE)
script_dir <- if (length(file_arg) > 0) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else getwd()
source(file.path(script_dir, "_common.R"))

shiny_bridge_ensure_libpaths(create = FALSE)
opts <- shiny_bridge_parse_cli_args()

app_dir <- if (!is.null(opts$dir)) opts$dir else if (length(opts$positional) >= 1L) opts$positional[[1]] else getwd()
as_json <- isTRUE(opts$json) || identical(opts$json, "true")

if (!dir.exists(app_dir)) {
  stop(sprintf("Dashboard directory does not exist: %s", app_dir))
}
app_dir <- normalizePath(app_dir, winslash = "/")

app_file <- file.path(app_dir, "app.R")
r_subdir <- file.path(app_dir, "R")
r_files <- character(0)
if (dir.exists(r_subdir)) {
  r_files <- sort(list.files(r_subdir, pattern = "\\.[Rr]$", full.names = TRUE))
}
if (file.exists(app_file)) {
  all_files <- c(r_files, app_file)
} else {
  all_files <- c(r_files, sort(list.files(app_dir, pattern = "^(ui|server|global)\\.[Rr]$", full.names = TRUE)))
}

parse_errors <- list()
for (f in all_files) {
  rel <- sub(paste0("^", gsub("([.|()\\^{}+$*?]|\\[|\\])", "\\\\\\1", app_dir), "/?"), "", normalizePath(f, winslash = "/"))
  tryCatch({
    parse(file = f)
  }, error = function(e) {
    parse_errors[[length(parse_errors) + 1L]] <<- list(
      file = rel,
      stage = "parse",
      message = conditionMessage(e)
    )
  })
}

load_errors <- list()
shiny_installed <- requireNamespace("shiny", quietly = TRUE)
load_checked <- FALSE

if (length(parse_errors) == 0L && shiny_installed && file.exists(app_file)) {
  load_checked <- TRUE
  old_wd <- getwd()
  on.exit(setwd(old_wd), add = TRUE)
  setwd(app_dir)

  tryCatch({
    app_env <- new.env(parent = globalenv())
    for (rf in r_files) {
      sys.source(rf, envir = app_env)
    }
    res <- sys.source(app_file, envir = app_env)
    # Check either shinyAppDir or returned value
    app_obj <- shiny::shinyAppDir(app_dir)
    if (!inherits(app_obj, "shiny.appobj")) {
      load_errors[[length(load_errors) + 1L]] <- list(
        file = "app.R",
        stage = "load",
        message = "app.R did not produce a valid shiny.appobj."
      )
    }
  }, error = function(e) {
    load_errors[[length(load_errors) + 1L]] <<- list(
      file = "app.R",
      stage = "load",
      message = conditionMessage(e)
    )
  })
}

valid <- (length(parse_errors) == 0L && length(load_errors) == 0L && length(all_files) > 0L)
result <- list(
  valid = valid,
  app_dir = app_dir,
  checked_files = I(sub(paste0("^", gsub("([.|()\\^{}+$*?]|\\[|\\])", "\\\\\\1", app_dir), "/?"), "", normalizePath(all_files, winslash = "/"))),
  shiny_load_checked = load_checked,
  shiny_installed = shiny_installed,
  errors = c(parse_errors, load_errors)
)

if (as_json) {
  cat(shiny_bridge_to_json(result, pretty = TRUE), "\n")
} else {
  if (valid) {
    cat(sprintf("[OK] Validated %d R file(s) in %s%s\n",
                length(all_files), app_dir,
                if (load_checked) " (syntax + shinyAppDir load OK)" else " (syntax OK; install 'shiny' for full load check)"))
  } else {
    cat(sprintf("[FAIL] Validation failed in %s:\n", app_dir))
    if (length(all_files) == 0L) {
      cat("  - No app.R or R/*.R files found.\n")
    }
    for (err in result$errors) {
      cat(sprintf("  - [%s] %s: %s\n", err$stage, err$file, err$message))
    }
  }
}

if (!valid) {
  quit(status = 1L)
}
