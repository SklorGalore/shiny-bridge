#!/usr/bin/env Rscript

# Doctor & Bootstrap script for shiny-bridge R dependencies
initial_args <- commandArgs(trailingOnly = FALSE)
file_arg <- grep("^--file=", initial_args, value = TRUE)
script_dir <- if (length(file_arg) > 0) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else getwd()
source(file.path(script_dir, "_common.R"))

opts <- shiny_bridge_parse_cli_args()
do_install <- isTRUE(opts$install) || identical(opts$install, "true")
include_optional <- isTRUE(opts$optional) || identical(opts$optional, "true")
as_json <- isTRUE(opts$json) || identical(opts$json, "true")
cran_repo <- if (!is.null(opts$repos)) opts$repos else "https://cloud.r-project.org"

core_pkgs <- c("jsonlite", "shiny", "bslib", "bsicons", "htmlwidgets", "ggplot2", "plotly", "reactable")
optional_pkgs <- c("readr", "arrow", "DBI", "RSQLite", "duckdb", "readxl")

user_lib <- shiny_bridge_user_lib()
shiny_bridge_ensure_libpaths(create = do_install)

installed_set <- rownames(installed.packages())
missing_core <- setdiff(core_pkgs, installed_set)
missing_optional <- setdiff(optional_pkgs, installed_set)

install_log <- character(0)
if (do_install) {
  targets <- missing_core
  if (include_optional) {
    targets <- unique(c(targets, missing_optional))
  }
  if (length(targets) > 0L) {
    if (!as_json) {
      cat(sprintf("[shiny-bridge] Installing %d R package(s) into %s from %s:\n  %s\n",
                  length(targets), user_lib, cran_repo, paste(targets, collapse = ", ")))
    }
    # Prefer binary packages on macOS/Windows when available for fast non-compiler installs
    pkg_type <- if (Sys.info()[["sysname"]] %in% c("Darwin", "Windows")) "both" else getOption("pkgType")
    options(install.packages.compile.from.source = "never")
    tryCatch({
      utils::install.packages(
        targets,
        lib = user_lib,
        repos = cran_repo,
        dependencies = c("Depends", "Imports", "LinkingTo"),
        quiet = as_json
      )
      install_log <- c(install_log, paste("Attempted install for:", paste(targets, collapse = ", ")))
    }, error = function(e) {
      install_log <<- c(install_log, paste("Install error:", conditionMessage(e)))
    })
    shiny_bridge_ensure_libpaths(create = FALSE)
    installed_set <- rownames(installed.packages())
    missing_core <- setdiff(core_pkgs, installed_set)
    missing_optional <- setdiff(optional_pkgs, installed_set)
  }
}

core_status <- lapply(stats::setNames(core_pkgs, core_pkgs), function(pkg) {
  is_inst <- pkg %in% installed_set
  list(
    installed = is_inst,
    version = if (is_inst) as.character(utils::packageVersion(pkg)) else NULL
  )
})

optional_status <- lapply(stats::setNames(optional_pkgs, optional_pkgs), function(pkg) {
  is_inst <- pkg %in% installed_set
  list(
    installed = is_inst,
    version = if (is_inst) as.character(utils::packageVersion(pkg)) else NULL
  )
})

report <- list(
  ready = length(missing_core) == 0L,
  r_version = R.version.string,
  platform = R.version$platform,
  user_lib = user_lib,
  user_lib_exists = dir.exists(user_lib),
  lib_paths = I(.libPaths()),
  missing_core = I(missing_core),
  missing_optional = I(missing_optional),
  core_packages = core_status,
  optional_packages = optional_status,
  install_log = I(install_log)
)

if (as_json) {
  cat(shiny_bridge_to_json(report, pretty = TRUE), "\n")
} else {
  cat("=== shiny-bridge Environment Check ===\n")
  cat("R Version : ", report$r_version, "\n", sep = "")
  cat("User Lib  : ", report$user_lib, if (report$user_lib_exists) " (exists)" else " (not created yet)", "\n", sep = "")
  cat("Status    : ", if (report$ready) "READY (all core dashboard packages installed)" else "MISSING CORE PACKAGES", "\n\n", sep = "")
  cat("Core Packages:\n")
  for (pkg in core_pkgs) {
    st <- core_status[[pkg]]
    mark <- if (st$installed) sprintf("[OK] %s (%s)", pkg, st$version) else sprintf("[MISSING] %s", pkg)
    cat("  ", mark, "\n", sep = "")
  }
  if (length(missing_core) > 0L) {
    cat("\nRun `shiny-bridge bootstrap` to install missing core packages into your user R library.\n")
  }
}

if (do_install && length(missing_core) > 0L) {
  quit(status = 1L)
}
