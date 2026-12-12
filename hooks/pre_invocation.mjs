#!/usr/bin/env node

// Fast, idempotent PreInvocation hook for Antigravity
// Surfaces new browser feedback, pinned/brushed data selections, and Shiny card errors at turn start.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.resume();
  });
}

function findBridgeDirs(roots) {
  const found = new Set();
  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;
    const direct = path.join(root, ".shiny-bridge");
    if (fs.existsSync(direct) && fs.statSync(direct).isDirectory()) {
      found.add(path.resolve(root));
    }
    try {
      const entries = fs.readdirSync(root, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith(".") || ent.name === "node_modules") continue;
        const childBridge = path.join(root, ent.name, ".shiny-bridge");
        if (fs.existsSync(childBridge) && fs.statSync(childBridge).isDirectory()) {
          found.add(path.resolve(root, ent.name));
        }
      }
    } catch {
      // ignore permission errors
    }
  }
  return Array.from(found);
}

function loadJsonSafe(filePath, fallback = null) {
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function loadPendingFeedback(appDir) {
  const fbPath = path.join(appDir, ".shiny-bridge", "feedback.jsonl");
  if (!fs.existsSync(fbPath)) return [];
  const lines = fs.readFileSync(fbPath, "utf8").split(/\r?\n/).filter((l) => l.trim().length > 0);
  const pending = [];
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if ((obj.status || "pending") === "pending") {
        pending.push(obj);
      }
    } catch {
      // ignore malformed line
    }
  }
  return pending;
}

function getHookStatePath(payload) {
  if (payload.artifactDirectoryPath) {
    return path.join(payload.artifactDirectoryPath, "scratch", ".shiny_bridge_hook_state.json");
  }
  return path.join(os.tmpdir(), "shiny_bridge_hook_state.json");
}

async function main() {
  const raw = (await readStdin()).trim();
  if (!raw) {
    process.stdout.write("{}\n");
    return;
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    process.stdout.write("{}\n");
    return;
  }

  // Gate strictly on start-of-turn (invocationNum === 0)
  if (Number(payload.invocationNum ?? 0) !== 0) {
    process.stdout.write("{}\n");
    return;
  }

  const candidateRoots = [];
  if (payload.cwd) candidateRoots.push(payload.cwd);
  if (Array.isArray(payload.workspacePaths)) {
    for (const wp of payload.workspacePaths) candidateRoots.push(wp);
  }

  const dashDirs = findBridgeDirs(candidateRoots);
  if (dashDirs.length === 0) {
    process.stdout.write("{}\n");
    return;
  }

  const convId = String(payload.conversationId || "default");
  const hookStatePath = getHookStatePath(payload);
  const hookState = loadJsonSafe(hookStatePath, {});
  const seen = hookState[convId] || { feedbackIds: [], errorSigs: [], selectionUpdatedAt: {} };

  const notices = [];
  const nextSeen = {
    feedbackIds: new Set(seen.feedbackIds || []),
    errorSigs: new Set(seen.errorSigs || []),
    selectionUpdatedAt: { ...(seen.selectionUpdatedAt || {}) }
  };

  for (const appDir of dashDirs) {
    const label = path.basename(appDir);
    const pending = loadPendingFeedback(appDir);
    const newFeedback = pending.filter((f) => f.id && !nextSeen.feedbackIds.has(f.id));

    if (newFeedback.length > 0) {
      const preview = newFeedback
        .slice(0, 3)
        .map((f) => {
          const tgt = f.card_id ? `card '${f.card_id}'` : (f.type || "note");
          const msg = String(f.message || "").slice(0, 140);
          return `[${f.id}] ${tgt}: "${msg}"`;
        })
        .join("; ");
      notices.push(`Dashboard '${label}' (${appDir}) has ${newFeedback.length} new pending UI note(s): ${preview}.`);
      for (const f of newFeedback) nextSeen.feedbackIds.add(f.id);
    }

    const liveState = loadJsonSafe(path.join(appDir, ".shiny-bridge", "state.json"), null);
    if (liveState && typeof liveState === "object") {
      // Check new card runtime errors
      const errs = liveState.errors && typeof liveState.errors === "object" ? Object.values(liveState.errors) : [];
      const newErrs = [];
      for (const e of errs) {
        const sig = `${appDir}:${e.card_id}:${e.message}`;
        if (!nextSeen.errorSigs.has(sig)) {
          newErrs.push(`${e.card_id}: ${String(e.message || "").slice(0, 120)}`);
          nextSeen.errorSigs.add(sig);
        }
      }
      if (newErrs.length > 0) {
        notices.push(`Dashboard '${label}' reported Shiny card error(s): ${newErrs.join(" | ")}.`);
      }

      // Check freshly brushed/selected data points
      const sels = liveState.selections && typeof liveState.selections === "object" ? Object.values(liveState.selections) : [];
      const freshSels = [];
      for (const s of sels) {
        const key = `${appDir}:${s.widget_id}`;
        if (s.row_count > 0 && s.updated_at && nextSeen.selectionUpdatedAt[key] !== s.updated_at) {
          freshSels.push(`${s.widget_id} (${s.row_count} row(s), ${s.event_type})`);
          nextSeen.selectionUpdatedAt[key] = s.updated_at;
        }
      }
      if (freshSels.length > 0) {
        notices.push(`User currently has active browser selection in '${label}': ${freshSels.join(", ")}.`);
      }
    }
  }

  // Persist updated seen state
  try {
    hookState[convId] = {
      feedbackIds: Array.from(nextSeen.feedbackIds).slice(-200),
      errorSigs: Array.from(nextSeen.errorSigs).slice(-100),
      selectionUpdatedAt: nextSeen.selectionUpdatedAt
    };
    fs.mkdirSync(path.dirname(hookStatePath), { recursive: true });
    fs.writeFileSync(hookStatePath, JSON.stringify(hookState, null, 2), "utf8");
  } catch {
    // non-fatal
  }

  if (notices.length === 0) {
    process.stdout.write("{}\n");
    return;
  }

  const result = {
    injectSteps: [
      {
        systemMessage: {
          systemMessage:
            `[shiny-bridge] ${notices.join(" ")} ` +
            `Use shiny_bridge_list_feedback / shiny_bridge_get_live_state (or \`shiny-bridge feedback list\` / \`shiny-bridge state\`) to inspect full selected rows & filters, and resolve items once addressed.`
        }
      }
    ],
    terminationBehavior: ""
  };

  process.stdout.write(JSON.stringify(result) + "\n");
}

main().catch(() => {
  process.stdout.write("{}\n");
});
