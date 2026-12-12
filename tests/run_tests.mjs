#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runGuidedSetup } from "../lib/shiny-bridge-core.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(REPO_ROOT, "bin", "shiny-bridge");
const MCP_PATH = path.join(REPO_ROOT, "mcp", "shiny-bridge-mcp-server.mjs");
const HOOK_PATH = path.join(REPO_ROOT, "hooks", "pre_invocation.mjs");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}\n         ${err.stack || err.message}`);
  }
}

function runCli(args, cwd = REPO_ROOT) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
    cwd,
    maxBuffer: 20 * 1024 * 1024
  });
}

function httpGetText(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 5000 }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ statusCode: res.statusCode, body }));
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("HTTP GET timed out"));
    });
  });
}

async function runMcpSession(requests, { contentLength = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP_PATH], { stdio: ["pipe", "pipe", "pipe"] });
    const responses = [];
    let buf = Buffer.alloc(0);
    let stderr = "";

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`MCP session timed out. Received ${responses.length}/${requests.length}. STDERR: ${stderr}`));
    }, 15000);

    child.stderr.on("data", (c) => (stderr += c.toString("utf8")));
    child.stdout.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length > 0) {
        const text = buf.toString("utf8");
        if (contentLength) {
          const idx = buf.indexOf("\r\n\r\n");
          if (idx === -1) break;
          const m = buf.slice(0, idx).toString("utf8").match(/Content-Length:\s*(\d+)/i);
          if (!m) break;
          const len = parseInt(m[1], 10);
          if (buf.length < idx + 4 + len) break;
          const payload = buf.slice(idx + 4, idx + 4 + len).toString("utf8");
          buf = buf.slice(idx + 4 + len);
          responses.push(JSON.parse(payload));
        } else {
          const nl = buf.indexOf("\n");
          if (nl === -1) break;
          const line = buf.slice(0, nl).toString("utf8").trim();
          buf = buf.slice(nl + 1);
          if (line) responses.push(JSON.parse(line));
        }
      }
      if (responses.length >= requests.length) {
        clearTimeout(timer);
        child.kill("SIGTERM");
        resolve(responses);
      }
    });

    for (const req of requests) {
      const payload = JSON.stringify(req);
      if (contentLength) {
        child.stdin.write(`Content-Length: ${Buffer.byteLength(payload, "utf8")}\r\n\r\n${payload}`);
      } else {
        child.stdin.write(payload + "\n");
      }
    }
  });
}

function runHook(stdinObj) {
  const res = spawnSync(process.execPath, [HOOK_PATH], {
    input: JSON.stringify(stdinObj),
    encoding: "utf8",
    cwd: REPO_ROOT
  });
  assert.equal(res.status, 0, `Hook exited with ${res.status}: ${res.stderr}`);
  return JSON.parse(res.stdout.trim());
}

async function main() {
  console.log("Running shiny-bridge automated verification suite...\n");
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "shiny-bridge-test-"));
  let doctorReport = null;

  try {
    // 1. CLI & Doctor
    await test("CLI doctor --json detects local R runtime & user library", async () => {
      const res = runCli(["doctor", "--json"]);
      assert.equal(res.status, 0, res.stderr);
      doctorReport = JSON.parse(res.stdout);
      assert.match(doctorReport.r_version, /R version/);
      assert.ok(doctorReport.user_lib && doctorReport.user_lib.length > 0);
      assert.ok(doctorReport.core_packages && typeof doctorReport.core_packages.shiny === "object");
    });

    // 2. Automated Data Profiling (built-in mtcars + synthetic multi-type CSV)
    await test("Profiler inspects built-in R dataset (mtcars) with roles, correlations & recommendations", async () => {
      const res = runCli(["profile", "mtcars", "--json"]);
      assert.equal(res.status, 0, res.stderr);
      const prof = JSON.parse(res.stdout);
      assert.equal(prof.row_count, 32);
      assert.ok(prof.roles.metrics.includes("mpg"));
      assert.ok(prof.roles.metrics.includes("wt"));
      assert.ok(prof.top_correlations.length > 0);
      assert.ok(prof.recommendations.charts.length > 0);
    });

    await test("Profiler inspects synthetic multi-type CSV (dates, categories, missing values, outliers)", async () => {
      const csvPath = path.join(tmpRoot, "sales.csv");
      const rows = [
        "order_date,region,revenue,units,is_vip",
        "2026-01-01,North,100,5,TRUE",
        "2026-01-02,South,110,6,FALSE",
        "2026-01-03,North,105,5,TRUE",
        "2026-01-04,East,115,7,FALSE",
        "2026-01-05,West,108,5,TRUE",
        "2026-01-06,North,,6,FALSE",
        "2026-01-07,South,102,5,TRUE",
        "2026-01-08,East,112,6,FALSE",
        "2026-01-09,West,9999,50,TRUE"
      ];
      fs.writeFileSync(csvPath, rows.join("\n") + "\n", "utf8");

      const res = runCli(["profile", csvPath, "--json"]);
      assert.equal(res.status, 0, res.stderr);
      const prof = JSON.parse(res.stdout);
      assert.equal(prof.row_count, 9);
      assert.ok(prof.roles.temporals.includes("order_date"), "Expected order_date to be detected as temporal");
      assert.ok(prof.roles.dimensions.includes("region"), "Expected region to be detected as dimension");
      const revCol = prof.columns.find((c) => c.name === "revenue");
      assert.ok(revCol, "Expected revenue column profile");
      assert.equal(revCol.missing_count, 1, "Expected 1 missing value in revenue");
      assert.ok(revCol.outlier_count >= 1, "Expected outlier detection for 9999 in revenue");
    });

    // 3. Dashboard Scaffolding & Validation
    const dashDir = path.join(tmpRoot, "demo-dash");
    await test("CLI init scaffolds modular Shiny + bslib dashboard and auto-wires data profile", async () => {
      const res = runCli(["init", dashDir, "--title", "Motor Trend Test", "--data", "mtcars", "--json"]);
      assert.equal(res.status, 0, res.stderr);
      const info = JSON.parse(res.stdout);
      assert.equal(info.title, "Motor Trend Test");
      assert.ok(fs.existsSync(path.join(dashDir, "app.R")));
      assert.ok(fs.existsSync(path.join(dashDir, "R", "_shiny_bridge.R")));
      assert.ok(fs.existsSync(path.join(dashDir, "R", "data.R")));
      assert.ok(fs.existsSync(path.join(dashDir, "R", "cards.R")));
      assert.ok(fs.existsSync(path.join(dashDir, "www", "shiny-bridge.js")));
      assert.ok(fs.existsSync(info.profile_saved_to));
    });

    await test("CLI validate passes on scaffolded dashboard and catches intentional syntax errors", async () => {
      const okRes = runCli(["validate", dashDir, "--json"]);
      assert.equal(okRes.status, 0, okRes.stderr || okRes.stdout);
      const okJson = JSON.parse(okRes.stdout);
      assert.equal(okJson.valid, true);

      // Inject syntax error into R/cards.R
      const cardsPath = path.join(dashDir, "R", "cards.R");
      const orig = fs.readFileSync(cardsPath, "utf8");
      fs.writeFileSync(cardsPath, orig + "\nbroken_fn <- function( { )\n", "utf8");
      try {
        const badRes = runCli(["validate", dashDir, "--json"]);
        assert.equal(badRes.status, 1);
        const badJson = JSON.parse(badRes.stdout);
        assert.equal(badJson.valid, false);
        assert.ok(badJson.errors.some((e) => e.stage === "parse" && e.file.includes("cards.R")));
      } finally {
        fs.writeFileSync(cardsPath, orig, "utf8");
      }
    });

    // 4. Feedback Queue & State Lifecycle
    await test("Feedback queue & state CLI lifecycle (list, state, resolve)", async () => {
      const bridgeDir = path.join(dashDir, ".shiny-bridge");
      fs.writeFileSync(
        path.join(bridgeDir, "state.json"),
        JSON.stringify(
          {
            updated_at: "2026-12-11T20:40:00Z",
            active_inputs: { x_metric: "wt", y_metric: "mpg" },
            selections: {
              scatter_plot: {
                widget_id: "scatter_plot",
                event_type: "plotly_selected",
                updated_at: "2026-12-11T20:39:59Z",
                row_count: 2,
                keys: ["15", "16"],
                sample_rows: [{ record_name: "Cadillac Fleetwood", mpg: 10.4, wt: 5.25 }]
              }
            },
            errors: {}
          },
          null,
          2
        )
      );
      fs.writeFileSync(
        path.join(bridgeDir, "feedback.jsonl"),
        JSON.stringify({
          id: "fb_test_001",
          timestamp: "2026-12-11T20:40:01Z",
          status: "pending",
          type: "card_comment",
          card_id: "primary_scatter",
          message: "Add a loess trendline"
        }) + "\n"
      );

      const stRes = runCli(["state", dashDir, "--json"]);
      assert.equal(stRes.status, 0);
      const stJson = JSON.parse(stRes.stdout);
      assert.equal(stJson.live_state.selections.scatter_plot.row_count, 2);
      assert.equal(stJson.pending_feedback_count, 1);

      const listRes = runCli(["feedback", "list", dashDir, "--json"]);
      assert.equal(listRes.status, 0);
      const listJson = JSON.parse(listRes.stdout);
      assert.equal(listJson.items.length, 1);
      assert.equal(listJson.items[0].id, "fb_test_001");

      const resolveRes = runCli([
        "feedback",
        "resolve",
        dashDir,
        "--id",
        "fb_test_001",
        "--note",
        "Added loess smoother",
        "--json"
      ]);
      assert.equal(resolveRes.status, 0);
      const resJson = JSON.parse(resolveRes.stdout);
      assert.equal(resJson.resolved_count, 1);

      const afterRes = runCli(["feedback", "list", dashDir, "--status", "pending", "--json"]);
      assert.equal(JSON.parse(afterRes.stdout).items.length, 0);
    });

    // 5. Stdio MCP Server Protocol (both NDJSON and Content-Length framing)
    await test("MCP server responds to initialize, tools/list, tools/call (NDJSON framing)", async () => {
      // Seed a pending feedback item for MCP tool verification
      fs.appendFileSync(
        path.join(dashDir, ".shiny-bridge", "feedback.jsonl"),
        JSON.stringify({
          id: "fb_mcp_002",
          timestamp: "2026-12-11T20:41:00Z",
          status: "pending",
          type: "card_comment",
          card_id: "category_breakdown",
          message: "Sort bars descending"
        }) + "\n"
      );

      const resps = await runMcpSession([
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {} } },
        { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
        { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "shiny_bridge_profile_data", arguments: { source: "mtcars", format: "json" } } },
        { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "shiny_bridge_list_feedback", arguments: { app_dir: dashDir } } },
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "shiny_bridge_resolve_feedback", arguments: { app_dir: dashDir, id: "fb_mcp_002", note: "Sorted bars" } }
        }
      ]);

      assert.equal(resps[0].result.serverInfo.name, "shiny-bridge");
      assert.equal(resps[1].result.tools.length, 8);
      const profOut = JSON.parse(resps[2].result.content[0].text);
      assert.equal(profOut.row_count, 32);
      const fbListOut = JSON.parse(resps[3].result.content[0].text);
      assert.equal(fbListOut.items[0].id, "fb_mcp_002");
      const fbResolveOut = JSON.parse(resps[4].result.content[0].text);
      assert.equal(fbResolveOut.resolved_count, 1);
    });

    await test("MCP server also supports Content-Length header framing", async () => {
      const resps = await runMcpSession(
        [
          { jsonrpc: "2.0", id: 10, method: "ping", params: {} },
          { jsonrpc: "2.0", id: 11, method: "resources/list", params: {} }
        ],
        { contentLength: true }
      );
      assert.deepEqual(resps[0].result, {});
      assert.equal(resps[1].result.resources.length, 2);
    });

    // 6. Antigravity PreInvocation Hook
    await test("PreInvocation hook injects new UI feedback/selections once and stays idempotent", async () => {
      const hookArtDir = path.join(tmpRoot, "artifacts");
      fs.appendFileSync(
        path.join(dashDir, ".shiny-bridge", "feedback.jsonl"),
        JSON.stringify({
          id: "fb_hook_003",
          timestamp: "2026-12-11T20:42:00Z",
          status: "pending",
          type: "card_comment",
          card_id: "primary_scatter",
          message: "Color points by cyl"
        }) + "\n"
      );

      const basePayload = {
        conversationId: "conv-test-123",
        cwd: tmpRoot,
        workspacePaths: [tmpRoot],
        artifactDirectoryPath: hookArtDir,
        invocationNum: 0
      };

      const first = runHook(basePayload);
      assert.ok(Array.isArray(first.injectSteps) && first.injectSteps.length === 1);
      assert.match(first.injectSteps[0].systemMessage.systemMessage, /fb_hook_003/);
      assert.match(first.injectSteps[0].systemMessage.systemMessage, /scatter_plot/);
      assert.equal(first.terminationBehavior, "");

      // Second invocation with same state must be idempotent ({})
      const second = runHook(basePayload);
      assert.deepEqual(second, {});

      // invocationNum > 0 must always return {}
      const midTurn = runHook({ ...basePayload, invocationNum: 1 });
      assert.deepEqual(midTurn, {});
    });

    // 6b. One-line installer & guided setup verification (isolated fake HOME)
    await test("install.sh and install.ps1 are valid and guided setup auto-configures Antigravity, Claude, Codex & Cursor", async () => {
      const shCheck = spawnSync("bash", ["-n", path.join(REPO_ROOT, "install.sh")], { encoding: "utf8" });
      assert.equal(shCheck.status, 0, shCheck.stderr);

      const ps1Content = fs.readFileSync(path.join(REPO_ROOT, "install.ps1"), "utf8");
      assert.match(ps1Content, /Find-Rscript/);
      assert.match(ps1Content, /bin\\shiny-bridge/);
      assert.match(ps1Content, /SetEnvironmentVariable\("Path"/);

      const fakeHome = path.join(tmpRoot, "fake-home");
      fs.mkdirSync(path.join(fakeHome, ".gemini"), { recursive: true });
      fs.mkdirSync(path.join(fakeHome, ".claude"), { recursive: true });
      fs.mkdirSync(path.join(fakeHome, ".codex"), { recursive: true });
      fs.mkdirSync(path.join(fakeHome, ".cursor"), { recursive: true });
      fs.writeFileSync(path.join(fakeHome, ".claude.json"), JSON.stringify({ existingKey: true }), "utf8");
      fs.writeFileSync(path.join(fakeHome, ".codex", "config.toml"), 'model = "o3"\n', "utf8");

      const first = runGuidedSetup({ skipR: true, homeDir: fakeHome });
      assert.deepEqual(first.agents_detected.sort(), ["antigravity", "claude", "codex", "cursor"]);
      assert.ok(fs.lstatSync(path.join(fakeHome, ".local", "bin", "shiny-bridge")).isSymbolicLink());
      assert.ok(fs.lstatSync(path.join(fakeHome, ".gemini", "config", "plugins", "shiny-bridge")).isSymbolicLink());
      assert.ok(fs.lstatSync(path.join(fakeHome, ".claude", "skills", "shiny-bridge")).isSymbolicLink());
      assert.ok(fs.lstatSync(path.join(fakeHome, ".codex", "skills", "shiny-bridge")).isSymbolicLink());

      const claudeCfg = JSON.parse(fs.readFileSync(path.join(fakeHome, ".claude.json"), "utf8"));
      assert.equal(claudeCfg.existingKey, true, "Must preserve unrelated keys in .claude.json");
      assert.ok(claudeCfg.mcpServers["shiny-bridge"].args[0].endsWith("shiny-bridge-mcp-server.mjs"));

      const codexToml = fs.readFileSync(path.join(fakeHome, ".codex", "config.toml"), "utf8");
      assert.match(codexToml, /model = "o3"/);
      assert.match(codexToml, /\[mcp_servers\.shiny-bridge\]/);

      // Second run must remain idempotent (no duplicate Codex TOML block)
      runGuidedSetup({ skipR: true, homeDir: fakeHome });
      const codexToml2 = fs.readFileSync(path.join(fakeHome, ".codex", "config.toml"), "utf8");
      assert.equal((codexToml2.match(/\[mcp_servers\.shiny-bridge\]/g) || []).length, 1);
    });

    // 7. Live Shiny Server Smoke Test (runs when core CRAN packages are installed)
    if (doctorReport && doctorReport.ready) {
      await test("Live Shiny hot-reload server starts, serves bslib + Agent HUD HTML, and stops cleanly", async () => {
        const port = 4399;
        const startRes = runCli(["serve", dashDir, "--bg", "--port", String(port), "--json"]);
        assert.equal(startRes.status, 0, `serve failed: ${startRes.stdout}\n${startRes.stderr}`);
        const startInfo = JSON.parse(startRes.stdout);
        assert.equal(startInfo.running, true);
        assert.equal(startInfo.ready, true);

        try {
          const page = await httpGetText(`http://127.0.0.1:${port}/`);
          assert.equal(page.statusCode, 200);
          assert.match(page.body, /Motor Trend Test/);
          assert.match(page.body, /shiny-bridge\.js/);
          assert.match(page.body, /shiny-bridge-hud-root/);
          assert.match(page.body, /data-shiny-bridge-id="primary_scatter"/);

          // Verify static asset is served
          const jsRes = await httpGetText(`http://127.0.0.1:${port}/shiny-bridge.js`);
          assert.equal(jsRes.statusCode, 200);
          assert.match(jsRes.body, /shiny_bridge_submit_feedback/);

          const stRes = runCli(["status", dashDir, "--json"]);
          assert.equal(JSON.parse(stRes.stdout).running, true);
        } finally {
          const stopRes = runCli(["stop", dashDir, "--json"]);
          assert.equal(stopRes.status, 0);
          assert.equal(JSON.parse(stopRes.stdout).stopped, true);
        }
      });
    } else {
      console.log("  [SKIP] Live Shiny server smoke test (run `./bin/shiny-bridge bootstrap` to install core R packages first)");
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
