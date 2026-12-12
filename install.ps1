# shiny-bridge 1-Line Installer for Windows (PowerShell 5.1 & PowerShell 7+)
# Usage: irm https://raw.githubusercontent.com/SklorGalore/shiny-bridge/main/install.ps1 | iex

$ErrorActionPreference = "Stop"

$RepoUrl = "https://github.com/SklorGalore/shiny-bridge.git"
$InstallDir = if ($env:SHINY_BRIDGE_HOME) { $env:SHINY_BRIDGE_HOME } else { Join-Path $HOME ".shiny-bridge-kit" }

function Write-Step([string]$Msg) { Write-Host "  * $Msg" -ForegroundColor Cyan }
function Write-Ok([string]$Msg)   { Write-Host "  [OK] $Msg" -ForegroundColor Green }
function Write-Warn([string]$Msg) { Write-Host "  [WARN] $Msg" -ForegroundColor Yellow }
function Write-Err([string]$Msg)  { Write-Host "  [ERROR] $Msg" -ForegroundColor Red }

function Find-Rscript {
    $cmd = Get-Command Rscript -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $searchRoots = @(
        (Join-Path $env:ProgramFiles "R"),
        (Join-Path ${env:ProgramFiles(x86)} "R"),
        (Join-Path $env:LOCALAPPDATA "Programs\R")
    ) | Where-Object { $_ -and (Test-Path $_) }

    foreach ($root in $searchRoots) {
        $versions = Get-ChildItem -Path $root -Directory -Filter "R-*" -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending
        foreach ($ver in $versions) {
            foreach ($sub in @("bin\x64\Rscript.exe", "bin\Rscript.exe")) {
                $candidate = Join-Path $ver.FullName $sub
                if (Test-Path $candidate) { return $candidate }
            }
        }
    }
    return $null
}

Write-Host ""
Write-Host "Installing shiny-bridge (Interactive R Dashboards + AI Agents)" -ForegroundColor White
Write-Host ""

# 1. Friendly prerequisite checks
$missing = $false

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Err "Git is not installed. Download at https://git-scm.com/download/win (or run: winget install Git.Git)"
    $missing = $true
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Err "Node.js is not installed. Download at https://nodejs.org (or run: winget install OpenJS.NodeJS.LTS)"
    $missing = $true
}

$rscriptPath = Find-Rscript
if (-not $rscriptPath) {
    Write-Err "R is not installed. Download at https://cran.r-project.org/bin/windows/base/ (or run: winget install RProject.R)"
    $missing = $true
} else {
    $env:SHINY_BRIDGE_RSCRIPT = $rscriptPath
    $rBinDir = Split-Path -Parent $rscriptPath
    if (-not (($env:Path -split ";") -contains $rBinDir)) {
        $env:Path = "$rBinDir;$env:Path"
    }
}

if ($missing) {
    Write-Host ""
    Write-Err "Please install the missing requirement(s) above, open a new PowerShell window, and re-run this installer."
    exit 1
}

Write-Ok "Found Git, Node.js, and R ($rscriptPath)."

# 2. Clone or update shiny-bridge
if (Test-Path (Join-Path $InstallDir ".git")) {
    Write-Step "Updating existing installation in $InstallDir..."
    try {
        git -C $InstallDir pull --ff-only --quiet
    } catch {
        Write-Warn "Could not fast-forward update; continuing with local copy."
    }
} else {
    Write-Step "Downloading shiny-bridge to $InstallDir..."
    git clone --depth 1 --quiet $RepoUrl $InstallDir
}
Write-Ok "Files ready at $InstallDir"

# 3. Ensure %USERPROFILE%\.local\bin is on User PATH
$localBin = Join-Path $HOME ".local\bin"
if (-not (Test-Path $localBin)) {
    New-Item -ItemType Directory -Path $localBin -Force | Out-Null
}
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$pathParts = @()
if ($userPath) {
    $pathParts = $userPath -split ";" | Where-Object { $_ -and $_.Trim().Length -gt 0 }
}
if (-not ($pathParts -contains $localBin)) {
    $newUserPath = (($pathParts + $localBin) -join ";")
    [Environment]::SetEnvironmentVariable("Path", $newUserPath, "User")
    $env:Path = "$localBin;$env:Path"
    Write-Ok "Added $localBin to your User PATH."
}

# 4. Run guided setup (R packages + auto-detect Antigravity, Claude Code, Codex, Cursor)
Write-Host ""
& node (Join-Path $InstallDir "bin\shiny-bridge") setup @args
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
