import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function getRepoRoot() {
  return path.resolve(__dirname, "..");
}

export function resolveRscript() {
  if (process.env.SHINY_BRIDGE_RSCRIPT) return process.env.SHINY_BRIDGE_RSCRIPT;
  if (process.platform === "win32") {
    const check = spawnSync("where", ["Rscript"], { encoding: "utf8" });
    if (check.status === 0) return "Rscript";
    const roots = [
      process.env.ProgramFiles && path.join(process.env.ProgramFiles, "R"),
      process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "R"),
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "R")
    ].filter(Boolean);
    for (const rRoot of roots) {
      if (!fs.existsSync(rRoot)) continue;
      const dirs = fs
        .readdirSync(rRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith("R-"))
        .map((d) => d.name)
        .sort()
        .reverse();
      for (const d of dirs) {
        for (const sub of [path.join("bin", "x64", "Rscript.exe"), path.join("bin", "Rscript.exe")]) {
          const candidate = path.join(rRoot, d, sub);
          if (fs.existsSync(candidate)) return candidate;
        }
      }
    }
  }
  return "Rscript";
}

function runRscriptSync(scriptRelPath, args = [], opts = {}) {
  const scriptPath = path.join(getRepoRoot(), scriptRelPath);
  const res = spawnSync(resolveRscript(), [scriptPath, ...args], {
    encoding: "utf8",
    maxBuffer: 25 * 1024 * 1024,
    cwd: opts.cwd || process.cwd(),
    env: { ...process.env, ...(opts.env || {}) }
  });
  if (res.error) {
    throw new Error(`Failed to invoke Rscript (${resolveRscript()}): ${res.error.message}`);
  }
  return {
    status: res.status ?? 1,
    stdout: res.stdout || "",
    stderr: res.stderr || ""
  };
}

function parseJsonFromOutput(stdout, stderr, contextLabel) {
  const trimmed = stdout.trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {
      // fall through
    }
  }
  throw new Error(
    `Expected JSON from ${contextLabel}, got:\nSTDOUT: ${trimmed.slice(0, 600)}\nSTDERR: ${stderr.slice(0, 600)}`
  );
}

export function runDoctor({ install = false, optional = false, repos = null } = {}) {
  const args = ["--json"];
  if (install) args.push("--install");
  if (optional) args.push("--optional");
  if (repos) args.push("--repos", repos);
  const res = runRscriptSync("r/bootstrap.R", args);
  const report = parseJsonFromOutput(res.stdout, res.stderr, "bootstrap.R");
  return { ...report, exit_code: res.status, stderr: res.stderr.trim() || undefined };
}

function slugify(str) {
  return String(str || "dataset")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "dataset";
}

export function profileData({ source, appDir = null, format = "md", table = null } = {}) {
  if (!source) {
    throw new Error("`source` is required (path to CSV/TSV/RDS/RData/Parquet/SQLite/DuckDB or R dataset name like 'mtcars').");
  }
  const resolvedSource = fs.existsSync(source) ? path.resolve(source) : source;
  const args = [resolvedSource, "--format", format];
  if (table) args.push("--table", table);

  let outJsonPath = null;
  if (appDir) {
    const absApp = path.resolve(appDir);
    const profilesDir = path.join(absApp, ".shiny-bridge", "profiles");
    fs.mkdirSync(profilesDir, { recursive: true });
    outJsonPath = path.join(profilesDir, `${slugify(path.basename(String(source)))}.json`);
    args.push("--out-json", outJsonPath);
  }

  const res = runRscriptSync("r/profile_data.R", args);
  if (res.status !== 0) {
    throw new Error(`Data profiling failed: ${res.stderr.trim() || res.stdout.trim()}`);
  }

  if (format === "json") {
    const parsed = parseJsonFromOutput(res.stdout, res.stderr, "profile_data.R");
    return { profile: parsed, saved_to: outJsonPath };
  }
  return { markdown: res.stdout.trim(), saved_to: outJsonPath };
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function initDashboard({ appDir, title = null, data = null, force = false } = {}) {
  if (!appDir) {
    throw new Error("Target dashboard directory (`appDir`) is required.");
  }
  const targetDir = path.resolve(appDir);
  if (fs.existsSync(path.join(targetDir, "app.R")) && !force) {
    throw new Error(`Dashboard already exists at ${targetDir}. Pass --force / force: true to overwrite.`);
  }

  const templateDir = path.join(getRepoRoot(), "templates", "shiny-bslib");
  copyDirRecursive(templateDir, targetDir);
  fs.mkdirSync(path.join(targetDir, ".shiny-bridge"), { recursive: true });

  const resolvedTitle = title || `${path.basename(targetDir)} Dashboard`;
  const appRPath = path.join(targetDir, "app.R");
  const appRContent = fs.readFileSync(appRPath, "utf8").replace("__SHINY_BRIDGE_APP_TITLE__", resolvedTitle.replace(/"/g, '\\"'));
  fs.writeFileSync(appRPath, appRContent, "utf8");

  let profileSummary = null;
  let profilePath = null;
  if (data) {
    const profRes = profileData({ source: data, appDir: targetDir, format: "json" });
    profileSummary = profRes.profile;
    profilePath = profRes.saved_to;

    const dataRPath = path.join(targetDir, "R", "data.R");
    const loaderExpr = profileSummary.loader_r_expr;
    const customDataR = `# Dataset loading and reactive filtering pipeline for shiny-bridge
# Auto-wired from profile of: ${data}

load_raw_data <- function() {
  d <- ${loaderExpr}
  shiny_bridge_with_row_keys(d)
}

shiny_bridge_infer_columns <- function(df) {
  cols <- setdiff(names(df), ".shiny_bridge_row_id")
  is_num <- vapply(cols, function(c) is.numeric(df[[c]]), logical(1))
  n_uniq <- vapply(cols, function(c) length(unique(df[[c]][!is.na(df[[c]])])), integer(1))

  num_cols <- cols[is_num]
  metric_cols <- num_cols[n_uniq[num_cols] > 8L]
  if (length(metric_cols) == 0L) metric_cols <- num_cols

  dim_cols <- cols[!is_num | (is_num & n_uniq <= 8L)]
  dim_cols <- dim_cols[n_uniq[dim_cols] < nrow(df) | n_uniq[dim_cols] <= 12L]

  list(
    metrics = metric_cols,
    dimensions = dim_cols,
    primary_metric = if (length(metric_cols) >= 1L) metric_cols[[1]] else NULL,
    secondary_metric = if (length(metric_cols) >= 2L) metric_cols[[2]] else if (length(metric_cols) == 1L) metric_cols[[1]] else NULL,
    primary_dim = if (length(dim_cols) >= 1L) dim_cols[[1]] else NULL
  )
}
`;
    fs.writeFileSync(dataRPath, customDataR, "utf8");
  }

  // Write .gitignore inside .shiny-bridge if not present
  const gitignorePath = path.join(targetDir, ".shiny-bridge", ".gitignore");
  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(gitignorePath, "server.json\nserver.log\nstate.json\n*.tmp.*\n", "utf8");
  }

  return {
    app_dir: targetDir,
    title: resolvedTitle,
    data_source: data || "datasets::mtcars (default)",
    profile_saved_to: profilePath,
    profile: profileSummary
      ? {
          dataset: profileSummary.dataset,
          row_count: profileSummary.row_count,
          col_count: profileSummary.col_count,
          roles: profileSummary.roles,
          recommendations: profileSummary.recommendations
        }
      : null
  };
}

export function validateDashboard({ appDir = process.cwd() } = {}) {
  const absDir = path.resolve(appDir);
  const res = runRscriptSync("r/validate_app.R", [absDir, "--json"]);
  return parseJsonFromOutput(res.stdout, res.stderr, "validate_app.R");
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function checkHttpReady(url, timeoutMs = 800) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

export function getServerStatus({ appDir = process.cwd() } = {}) {
  const absDir = path.resolve(appDir);
  const serverJsonPath = path.join(absDir, ".shiny-bridge", "server.json");
  const logPath = path.join(absDir, ".shiny-bridge", "server.log");
  if (!fs.existsSync(serverJsonPath)) {
    return { running: false, app_dir: absDir, log_path: fs.existsSync(logPath) ? logPath : null };
  }
  try {
    const info = JSON.parse(fs.readFileSync(serverJsonPath, "utf8"));
    const alive = isPidAlive(Number(info.pid));
    if (!alive) {
      return { running: false, stale_server_json: true, ...info, log_path: fs.existsSync(logPath) ? logPath : null };
    }
    return { running: true, ...info, log_path: fs.existsSync(logPath) ? logPath : null };
  } catch (err) {
    return { running: false, app_dir: absDir, error: err.message };
  }
}

export function stopDashboard({ appDir = process.cwd() } = {}) {
  const absDir = path.resolve(appDir);
  const st = getServerStatus({ appDir: absDir });
  const serverJsonPath = path.join(absDir, ".shiny-bridge", "server.json");

  if (!st.pid) {
    return { stopped: false, message: "No running shiny-bridge server found for this directory.", app_dir: absDir };
  }
  if (isPidAlive(Number(st.pid))) {
    try {
      process.kill(Number(st.pid), "SIGTERM");
    } catch (err) {
      return { stopped: false, error: err.message, pid: st.pid, app_dir: absDir };
    }
  }
  if (fs.existsSync(serverJsonPath)) {
    try {
      fs.unlinkSync(serverJsonPath);
    } catch {
      // ignore
    }
  }
  return { stopped: true, pid: st.pid, url: st.url, app_dir: absDir };
}

export async function serveDashboard({
  appDir = process.cwd(),
  port = 4321,
  host = "127.0.0.1",
  bg = false,
  open = false
} = {}) {
  const absDir = path.resolve(appDir);
  const bridgeDir = path.join(absDir, ".shiny-bridge");
  fs.mkdirSync(bridgeDir, { recursive: true });

  const existing = getServerStatus({ appDir: absDir });
  if (existing.running) {
    return { already_running: true, ...existing };
  }

  const serveScript = path.join(getRepoRoot(), "r", "serve_app.R");
  const args = [serveScript, absDir, "--port", String(port), "--host", String(host)];
  if (open) args.push("--open");

  if (!bg) {
    return new Promise((resolve, reject) => {
      const child = spawn(resolveRscript(), args, { stdio: "inherit", cwd: absDir });
      child.on("error", reject);
      child.on("exit", (code) => resolve({ exited: true, code }));
    });
  }

  const logPath = path.join(bridgeDir, "server.log");
  const outFd = fs.openSync(logPath, "a");
  const child = spawn(resolveRscript(), args, {
    cwd: absDir,
    detached: true,
    stdio: ["ignore", outFd, outFd]
  });
  child.unref();
  fs.closeSync(outFd);

  const url = `http://${host}:${port}`;
  const deadline = Date.now() + 12000;
  let ready = false;
  while (Date.now() < deadline) {
    if (!isPidAlive(child.pid)) break;
    ready = await checkHttpReady(url, 600);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 300));
  }

  const logTail = readLogTail(logPath, 25);
  if (!ready) {
    return {
      running: isPidAlive(child.pid),
      ready: false,
      pid: child.pid,
      url,
      port: Number(port),
      app_dir: absDir,
      log_path: logPath,
      log_tail: logTail
    };
  }

  return {
    running: true,
    ready: true,
    pid: child.pid,
    url,
    port: Number(port),
    app_dir: absDir,
    autoreload: true,
    log_path: logPath
  };
}

function readLogTail(logPath, lines = 30) {
  if (!fs.existsSync(logPath)) return "";
  const content = fs.readFileSync(logPath, "utf8");
  return content.split(/\r?\n/).slice(-lines).join("\n").trim();
}

export function getLiveState({ appDir = process.cwd() } = {}) {
  const absDir = path.resolve(appDir);
  const statePath = path.join(absDir, ".shiny-bridge", "state.json");
  const logPath = path.join(absDir, ".shiny-bridge", "server.log");
  const server = getServerStatus({ appDir: absDir });

  let state = null;
  if (fs.existsSync(statePath)) {
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch (err) {
      state = { parse_error: err.message };
    }
  }

  const feedback = listFeedback({ appDir: absDir, status: "pending" });
  return {
    app_dir: absDir,
    server,
    live_state: state,
    pending_feedback_count: feedback.items.length,
    recent_log: readLogTail(logPath, 15)
  };
}

export function listFeedback({ appDir = process.cwd(), status = "pending" } = {}) {
  const absDir = path.resolve(appDir);
  const fbPath = path.join(absDir, ".shiny-bridge", "feedback.jsonl");
  if (!fs.existsSync(fbPath)) {
    return { app_dir: absDir, total: 0, items: [] };
  }
  const lines = fs.readFileSync(fbPath, "utf8").split(/\r?\n/).filter((l) => l.trim().length > 0);
  const allItems = [];
  for (const line of lines) {
    try {
      allItems.push(JSON.parse(line));
    } catch {
      // skip corrupted partial line
    }
  }
  const filtered =
    status === "all"
      ? allItems
      : allItems.filter((item) => (item.status || "pending") === status);

  return {
    app_dir: absDir,
    total: allItems.length,
    filter_status: status,
    items: filtered
  };
}

function atomicWriteFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, content, "utf8");
  fs.renameSync(tmp, filePath);
}

export function resolveFeedback({ appDir = process.cwd(), id = null, all = false, note = "" } = {}) {
  const absDir = path.resolve(appDir);
  const fbPath = path.join(absDir, ".shiny-bridge", "feedback.jsonl");
  if (!fs.existsSync(fbPath)) {
    return { resolved_count: 0, resolved_ids: [], app_dir: absDir };
  }
  if (!id && !all) {
    throw new Error("Specify `id` (feedback ID) or `all: true` (`--all`) to resolve feedback.");
  }

  const lines = fs.readFileSync(fbPath, "utf8").split(/\r?\n/).filter((l) => l.trim().length > 0);
  const resolvedIds = [];
  const nowIso = new Date().toISOString();

  const updated = lines.map((line) => {
    try {
      const obj = JSON.parse(line);
      const isPending = (obj.status || "pending") === "pending";
      const match = (all && isPending) || (id && obj.id === id);
      if (match) {
        obj.status = "resolved";
        obj.resolved_at = nowIso;
        if (note) obj.resolution_note = note;
        resolvedIds.push(obj.id);
      }
      return JSON.stringify(obj);
    } catch {
      return line;
    }
  });

  atomicWriteFile(fbPath, updated.join("\n") + (updated.length ? "\n" : ""));
  return {
    app_dir: absDir,
    resolved_count: resolvedIds.length,
    resolved_ids: resolvedIds
  };
}

export function clearFeedback({ appDir = process.cwd() } = {}) {
  const absDir = path.resolve(appDir);
  const fbPath = path.join(absDir, ".shiny-bridge", "feedback.jsonl");
  if (fs.existsSync(fbPath)) {
    atomicWriteFile(fbPath, "");
  }
  return { cleared: true, app_dir: absDir };
}

function ensureSymlink(src, dest, dryRun = false) {
  const isDir = fs.existsSync(src) && fs.statSync(src).isDirectory();
  if (dryRun) {
    return { action: process.platform === "win32" && isDir ? "junction" : "symlink", src, dest, dry_run: true };
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    const st = fs.lstatSync(dest);
    if (st.isSymbolicLink() || st.isFile()) {
      fs.unlinkSync(dest);
    } else {
      return { action: "skipped_existing_dir", src, dest };
    }
  } catch {
    // dest does not exist yet
  }
  // On Windows, directory junctions work without Administrator privileges
  if (process.platform === "win32" && isDir) {
    fs.symlinkSync(src, dest, "junction");
    return { action: "junctioned", src, dest };
  }
  fs.symlinkSync(src, dest);
  return { action: "symlinked", src, dest };
}

function ensureCliExecutable(cliSrc, homeDir, dryRun = false) {
  const binDir = path.join(homeDir, ".local", "bin");
  if (process.platform === "win32") {
    const cmdDest = path.join(binDir, "shiny-bridge.cmd");
    if (dryRun) {
      return { action: "write_cmd_shim", src: cliSrc, dest: cmdDest, dry_run: true };
    }
    fs.mkdirSync(binDir, { recursive: true });
    const shim = `@echo off\r\nnode "${cliSrc}" %*\r\n`;
    fs.writeFileSync(cmdDest, shim, "utf8");
    return { action: "created_cmd_shim", src: cliSrc, dest: cmdDest };
  }
  return ensureSymlink(cliSrc, path.join(binDir, "shiny-bridge"), dryRun);
}

function commandExists(cmd) {
  const res = spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8" });
  return res.status === 0;
}

function mergeJsonMcpConfig(configPath, serverName, serverEntry, dryRun = false) {
  let existing = {};
  if (fs.existsSync(configPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(configPath, "utf8"));
    } catch {
      return { action: "skipped_invalid_json", path: configPath };
    }
  }
  const already = existing.mcpServers && existing.mcpServers[serverName];
  if (dryRun) {
    return { action: already ? "would_update_mcp_json" : "would_add_mcp_json", path: configPath, dry_run: true };
  }
  if (!existing.mcpServers || typeof existing.mcpServers !== "object") {
    existing.mcpServers = {};
  }
  existing.mcpServers[serverName] = serverEntry;
  atomicWriteFile(configPath, JSON.stringify(existing, null, 2) + "\n");
  return { action: already ? "updated_mcp_json" : "added_mcp_json", path: configPath };
}

function mergeCodexTomlMcp(configPath, serverName, mcpPath, dryRun = false) {
  const header = `[mcp_servers.${serverName}]`;
  let existing = "";
  if (fs.existsSync(configPath)) {
    try {
      existing = fs.readFileSync(configPath, "utf8");
    } catch (err) {
      return { action: "skipped_unreadable_toml", path: configPath, error: err.message };
    }
  }
  if (existing.includes(header)) {
    return { action: "already_configured", path: configPath };
  }
  if (dryRun) {
    return { action: "would_append_codex_toml", path: configPath, dry_run: true };
  }
  const block = `\n${header}\ncommand = "node"\nargs = [${JSON.stringify(mcpPath)}]\n`;
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, existing.trimEnd() + "\n" + block, "utf8");
  return { action: "appended_codex_toml", path: configPath };
}

function ensureLocalBinOnPath(dryRun = false) {
  const localBin = path.join(os.homedir(), ".local", "bin");
  const currentPath = (process.env.PATH || "").split(path.delimiter);
  if (currentPath.includes(localBin)) {
    return { already_on_path: true };
  }
  const shell = path.basename(process.env.SHELL || "zsh");
  const rcFile = path.join(os.homedir(), shell === "bash" ? ".bashrc" : ".zshrc");
  const exportLine = 'export PATH="$HOME/.local/bin:$PATH"';
  const existing = fs.existsSync(rcFile) ? fs.readFileSync(rcFile, "utf8") : "";
  if (existing.includes(".local/bin")) {
    return { already_in_rc: true, rc_file: rcFile };
  }
  if (dryRun) {
    return { action: "would_add_path_to_rc", rc_file: rcFile, dry_run: true };
  }
  fs.appendFileSync(rcFile, `\n# Added by shiny-bridge\n${exportLine}\n`, "utf8");
  return { action: "added_path_to_rc", rc_file: rcFile };
}

export function runGuidedSetup({ dryRun = false, skipR = false, fixPath = false, homeDir = null } = {}) {
  const root = getRepoRoot();
  const home = homeDir || os.homedir();
  const mcpPath = path.join(root, "mcp", "shiny-bridge-mcp-server.mjs");
  const mcpEntry = { command: "node", args: [mcpPath] };

  const summary = {
    repo_root: root,
    dry_run: dryRun,
    r_packages: null,
    cli: null,
    path_update: null,
    agents_detected: [],
    agents_configured: []
  };

  // 1. R packages bootstrap (unless skipped or dry-run)
  if (skipR) {
    summary.r_packages = { skipped: true };
  } else if (dryRun) {
    const doc = runDoctor({ install: false });
    summary.r_packages = { ready: doc.ready, missing_core: doc.missing_core, dry_run: true };
  } else {
    const doc = runDoctor({ install: false });
    if (doc.ready) {
      summary.r_packages = { ready: true, already_installed: true };
    } else {
      const boot = runDoctor({ install: true });
      summary.r_packages = { ready: boot.ready, missing_core: boot.missing_core };
    }
  }

  // 2. Link CLI into ~/.local/bin (symlink on macOS/Linux, .cmd shim on Windows)
  summary.cli = ensureCliExecutable(path.join(root, "bin", "shiny-bridge"), home, dryRun);
  if (fixPath && !homeDir && process.platform !== "win32") {
    summary.path_update = ensureLocalBinOnPath(dryRun);
  }

  // 3. Auto-detect installed AI coding assistants and wire them cleanly
  // Antigravity
  const hasAntigravity = fs.existsSync(path.join(home, ".gemini")) || commandExists("agy");
  if (hasAntigravity) {
    summary.agents_detected.push("antigravity");
    const res = ensureSymlink(root, path.join(home, ".gemini", "config", "plugins", "shiny-bridge"), dryRun);
    summary.agents_configured.push({
      agent: "antigravity",
      details: "Plugin installed (MCP tools + skill + rules + live browser hook)",
      plugin: res
    });
  }

  // Claude Code
  const hasClaude = fs.existsSync(path.join(home, ".claude")) || commandExists("claude");
  if (hasClaude) {
    summary.agents_detected.push("claude");
    const skillRes = ensureSymlink(
      path.join(root, "skills", "shiny-bridge"),
      path.join(home, ".claude", "skills", "shiny-bridge"),
      dryRun
    );
    let mcpRes;
    if (!dryRun && !homeDir && commandExists("claude")) {
      const addRes = spawnSync("claude", ["mcp", "add", "-s", "user", "shiny-bridge", "--", "node", mcpPath], {
        encoding: "utf8"
      });
      if (addRes.status === 0) {
        mcpRes = { action: "registered_via_claude_cli" };
      } else {
        mcpRes = mergeJsonMcpConfig(path.join(home, ".claude.json"), "shiny-bridge", mcpEntry, dryRun);
      }
    } else {
      mcpRes = mergeJsonMcpConfig(path.join(home, ".claude.json"), "shiny-bridge", mcpEntry, dryRun);
    }
    summary.agents_configured.push({
      agent: "claude",
      details: "Skill + MCP server configured",
      skill: skillRes,
      mcp: mcpRes
    });
  }

  // OpenAI Codex
  const hasCodex = fs.existsSync(path.join(home, ".codex")) || commandExists("codex");
  if (hasCodex) {
    summary.agents_detected.push("codex");
    const skillRes = ensureSymlink(
      path.join(root, "skills", "shiny-bridge"),
      path.join(home, ".codex", "skills", "shiny-bridge"),
      dryRun
    );
    let mcpRes;
    if (!dryRun && !homeDir && commandExists("codex")) {
      const addRes = spawnSync("codex", ["mcp", "add", "shiny-bridge", "--", "node", mcpPath], {
        encoding: "utf8"
      });
      if (addRes.status === 0) {
        mcpRes = { action: "registered_via_codex_cli" };
      } else {
        mcpRes = mergeCodexTomlMcp(path.join(home, ".codex", "config.toml"), "shiny-bridge", mcpPath, dryRun);
      }
    } else {
      mcpRes = mergeCodexTomlMcp(path.join(home, ".codex", "config.toml"), "shiny-bridge", mcpPath, dryRun);
    }
    summary.agents_configured.push({
      agent: "codex",
      details: "Skill + MCP server configured",
      skill: skillRes,
      mcp: mcpRes
    });
  }

  // Cursor
  const hasCursor = fs.existsSync(path.join(home, ".cursor"));
  if (hasCursor) {
    summary.agents_detected.push("cursor");
    const mcpRes = mergeJsonMcpConfig(path.join(home, ".cursor", "mcp.json"), "shiny-bridge", mcpEntry, dryRun);
    summary.agents_configured.push({
      agent: "cursor",
      details: "MCP server configured in ~/.cursor/mcp.json",
      mcp: mcpRes
    });
  }

  return summary;
}

export function installIntegrations({ target = "all", dryRun = false } = {}) {
  const root = getRepoRoot();
  const home = os.homedir();
  const results = [];

  const doTarget = (name) => target === "all" || target === name;

  if (doTarget("bin")) {
    results.push({ target: "bin", ...ensureCliExecutable(path.join(root, "bin", "shiny-bridge"), home, dryRun) });
  }
  if (doTarget("antigravity")) {
    const dest = path.join(home, ".gemini", "config", "plugins", "shiny-bridge");
    results.push({ target: "antigravity", ...ensureSymlink(root, dest, dryRun) });
  }
  if (doTarget("claude")) {
    const dest = path.join(home, ".claude", "skills", "shiny-bridge");
    const mcpPath = path.join(root, "mcp", "shiny-bridge-mcp-server.mjs");
    results.push({
      target: "claude",
      ...ensureSymlink(path.join(root, "skills", "shiny-bridge"), dest, dryRun),
      mcp_cli: `claude mcp add shiny-bridge -- node "${mcpPath}"`,
      mcp_snippet: {
        mcpServers: {
          "shiny-bridge": {
            command: "node",
            args: [mcpPath]
          }
        }
      }
    });
  }
  if (doTarget("cursor")) {
    const mcpPath = path.join(root, "mcp", "shiny-bridge-mcp-server.mjs");
    results.push({
      target: "cursor",
      action: "snippet_provided",
      mcp_json_path: ".cursor/mcp.json",
      mcp_snippet: {
        mcpServers: {
          "shiny-bridge": {
            command: "node",
            args: [mcpPath]
          }
        }
      },
      rules_source: path.join(root, "rules", "AGENTS.md")
    });
  }
  if (doTarget("codex")) {
    const dest = path.join(home, ".codex", "skills", "shiny-bridge");
    const mcpPath = path.join(root, "mcp", "shiny-bridge-mcp-server.mjs");
    results.push({
      target: "codex",
      ...ensureSymlink(path.join(root, "skills", "shiny-bridge"), dest, dryRun),
      mcp_cli: `codex mcp add shiny-bridge -- node "${mcpPath}"`,
      mcp_toml_snippet: `[mcp_servers.shiny-bridge]\ncommand = "node"\nargs = ["${mcpPath}"]`
    });
  }

  return { repo_root: root, target, dry_run: dryRun, results };
}
