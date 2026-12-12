#!/usr/bin/env node

// Zero-dependency Stdio MCP Server for shiny-bridge (JSON-RPC 2.0, supports both NDJSON & Content-Length framing)
import {
  runDoctor,
  profileData,
  initDashboard,
  validateDashboard,
  serveDashboard,
  getServerStatus,
  stopDashboard,
  getLiveState,
  listFeedback,
  resolveFeedback
} from "../lib/shiny-bridge-core.mjs";

const SERVER_INFO = { name: "shiny-bridge", version: "0.1.0" };

const TOOLS = [
  {
    name: "shiny_bridge_doctor",
    description:
      "Check local R environment and required Shiny/bslib/plotly/ggplot2/reactable packages. Optionally installs missing core packages into R_LIBS_USER.",
    inputSchema: {
      type: "object",
      properties: {
        install_missing: { type: "boolean", description: "Install missing core R dashboard packages into R_LIBS_USER" },
        include_optional: { type: "boolean", description: "Also install optional readers (readr, arrow, DBI, RSQLite, duckdb, readxl)" }
      }
    }
  },
  {
    name: "shiny_bridge_profile_data",
    description:
      "Automatically profile a CSV, TSV, RDS, RData, Parquet, SQLite, DuckDB, or built-in R dataset (e.g. 'mtcars') and return schema, quantiles, outliers, correlations, and recommended Shiny/plotly dashboard cards.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", description: "Path to data file or built-in R dataset name (e.g. 'mtcars' or 'ggplot2::diamonds')" },
        app_dir: { type: "string", description: "Optional dashboard directory to persist .shiny-bridge/profiles/<name>.json" },
        format: { type: "string", enum: ["md", "json"], description: "Output format (default: md)" },
        table: { type: "string", description: "Optional table/sheet/object name for multi-table sources" }
      },
      required: ["source"]
    }
  },
  {
    name: "shiny_bridge_init_dashboard",
    description:
      "Scaffold a modular, hot-reloading R Shiny + bslib dashboard wired with the two-way Agent Collaboration Bridge (live state sync, plotly brushing capture, reactable selection, card comment HUD).",
    inputSchema: {
      type: "object",
      properties: {
        app_dir: { type: "string", description: "Target directory for the Shiny dashboard" },
        title: { type: "string", description: "Dashboard title" },
        data: { type: "string", description: "Optional data file or built-in R dataset to profile and auto-wire into R/data.R" },
        force: { type: "boolean", description: "Overwrite existing app.R if present" }
      },
      required: ["app_dir"]
    }
  },
  {
    name: "shiny_bridge_validate",
    description:
      "Run fast syntax parsing and shinyAppDir startup validation on an shiny-bridge Shiny dashboard before/after editing R code.",
    inputSchema: {
      type: "object",
      properties: {
        app_dir: { type: "string", description: "Dashboard directory (defaults to current working directory)" }
      }
    }
  },
  {
    name: "shiny_bridge_serve",
    description:
      "Start, check status of, or stop the live hot-reloading Shiny development server for a dashboard.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["start", "status", "stop"], description: "Lifecycle action" },
        app_dir: { type: "string", description: "Dashboard directory (defaults to current working directory)" },
        port: { type: "integer", description: "Localhost port for start (default: 4321)" }
      },
      required: ["action"]
    }
  },
  {
    name: "shiny_bridge_get_live_state",
    description:
      "Read live browser state from .shiny-bridge/state.json: current sidebar filter inputs, brushed plotly points, selected reactable rows, active card render errors, and server logs.",
    inputSchema: {
      type: "object",
      properties: {
        app_dir: { type: "string", description: "Dashboard directory (defaults to current working directory)" }
      }
    }
  },
  {
    name: "shiny_bridge_list_feedback",
    description:
      "List user feedback items submitted from the browser Agent HUD (card comments, pinned chart/table data selections, and flagged render errors).",
    inputSchema: {
      type: "object",
      properties: {
        app_dir: { type: "string", description: "Dashboard directory (defaults to current working directory)" },
        status: { type: "string", enum: ["pending", "resolved", "all"], description: "Filter feedback status (default: pending)" }
      }
    }
  },
  {
    name: "shiny_bridge_resolve_feedback",
    description:
      "Mark one or all browser feedback items as resolved (with an optional resolution note that immediately appears in the user's browser HUD).",
    inputSchema: {
      type: "object",
      properties: {
        app_dir: { type: "string", description: "Dashboard directory (defaults to current working directory)" },
        id: { type: "string", description: "Specific feedback ID (e.g. fb_...)" },
        all: { type: "boolean", description: "Resolve all pending feedback items" },
        note: { type: "string", description: "Short summary shown to the user in the browser HUD" }
      }
    }
  }
];

let useContentLengthFraming = false;

function writeMessage(obj) {
  const payload = JSON.stringify(obj);
  if (useContentLengthFraming) {
    const byteLen = Buffer.byteLength(payload, "utf8");
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(payload + "\n");
  }
}

function sendResult(id, result) {
  writeMessage({ jsonrpc: "2.0", id, result });
}

function sendError(id, code, message) {
  writeMessage({ jsonrpc: "2.0", id, error: { code, message } });
}

function textResult(value, isError = false) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return {
    content: [{ type: "text", text }],
    ...(isError ? { isError: true } : {})
  };
}

async function handleToolCall(name, args = {}) {
  switch (name) {
    case "shiny_bridge_doctor":
      return textResult(
        runDoctor({
          install: Boolean(args.install_missing),
          optional: Boolean(args.include_optional)
        })
      );
    case "shiny_bridge_profile_data": {
      const fmt = args.format || "md";
      const res = profileData({
        source: args.source,
        appDir: args.app_dir || null,
        format: fmt,
        table: args.table || null
      });
      return textResult(fmt === "json" ? res.profile : res.markdown);
    }
    case "shiny_bridge_init_dashboard":
      return textResult(
        initDashboard({
          appDir: args.app_dir,
          title: args.title || null,
          data: args.data || null,
          force: Boolean(args.force)
        })
      );
    case "shiny_bridge_validate":
      return textResult(validateDashboard({ appDir: args.app_dir || process.cwd() }));
    case "shiny_bridge_serve": {
      const appDir = args.app_dir || process.cwd();
      if (args.action === "start") {
        return textResult(await serveDashboard({ appDir, port: args.port || 4321, bg: true }));
      }
      if (args.action === "stop") {
        return textResult(stopDashboard({ appDir }));
      }
      return textResult(getServerStatus({ appDir }));
    }
    case "shiny_bridge_get_live_state":
      return textResult(getLiveState({ appDir: args.app_dir || process.cwd() }));
    case "shiny_bridge_list_feedback":
      return textResult(listFeedback({ appDir: args.app_dir || process.cwd(), status: args.status || "pending" }));
    case "shiny_bridge_resolve_feedback":
      return textResult(
        resolveFeedback({
          appDir: args.app_dir || process.cwd(),
          id: args.id || null,
          all: Boolean(args.all),
          note: args.note || ""
        })
      );
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === "initialize") {
      const proto = (params && params.protocolVersion) || "2025-03-26";
      sendResult(id, {
        protocolVersion: proto,
        capabilities: {
          tools: {},
          resources: {}
        },
        serverInfo: SERVER_INFO
      });
      return;
    }

    if (method === "ping") {
      sendResult(id, {});
      return;
    }

    if (method === "tools/list") {
      sendResult(id, { tools: TOOLS });
      return;
    }

    if (method === "tools/call") {
      const toolName = params && params.name;
      const toolArgs = (params && params.arguments) || {};
      try {
        const result = await handleToolCall(toolName, toolArgs);
        sendResult(id, result);
      } catch (err) {
        sendResult(id, textResult(`Error executing ${toolName}: ${err.message}`, true));
      }
      return;
    }

    if (method === "resources/list") {
      sendResult(id, {
        resources: [
          {
            uri: "shiny-bridge://state",
            name: "Live Dashboard State",
            description: "Current Shiny inputs, brushed chart selections, table selections, and render errors",
            mimeType: "application/json"
          },
          {
            uri: "shiny-bridge://feedback",
            name: "Pending Browser Feedback",
            description: "User card comments and pinned data selections from the dashboard HUD",
            mimeType: "application/json"
          }
        ]
      });
      return;
    }

    if (method === "resources/read") {
      const uri = params && params.uri;
      if (uri === "shiny-bridge://state") {
        sendResult(id, {
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify(getLiveState({ appDir: process.cwd() }), null, 2)
            }
          ]
        });
        return;
      }
      if (uri === "shiny-bridge://feedback") {
        sendResult(id, {
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify(listFeedback({ appDir: process.cwd(), status: "pending" }), null, 2)
            }
          ]
        });
        return;
      }
      sendError(id, -32602, `Unknown resource URI: ${uri}`);
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    sendError(id, -32603, err.message || "Internal error");
  }
}

// Dual framing parser: supports Content-Length headers and newline-delimited JSON
let buffer = Buffer.alloc(0);

function drainBuffer() {
  while (buffer.length > 0) {
    const asText = buffer.toString("utf8");
    const trimmedLeading = asText.replace(/^[\r\n]+/, "");
    if (trimmedLeading.length !== asText.length) {
      buffer = Buffer.from(trimmedLeading, "utf8");
      if (buffer.length === 0) return;
    }

    if (/^Content-Length:\s*\d+/i.test(asText)) {
      useContentLengthFraming = true;
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const headerStr = buffer.slice(0, headerEnd).toString("utf8");
      const match = headerStr.match(/Content-Length:\s*(\d+)/i);
      if (!match) return;
      const contentLen = parseInt(match[1], 10);
      const totalLen = headerEnd + 4 + contentLen;
      if (buffer.length < totalLen) return;
      const bodyStr = buffer.slice(headerEnd + 4, totalLen).toString("utf8");
      buffer = buffer.slice(totalLen);
      try {
        const msg = JSON.parse(bodyStr);
        handleRequest(msg);
      } catch {
        // ignore malformed frame
      }
    } else {
      const nlIdx = buffer.indexOf("\n");
      if (nlIdx === -1) return;
      const line = buffer.slice(0, nlIdx).toString("utf8").trim();
      buffer = buffer.slice(nlIdx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        handleRequest(msg);
      } catch {
        // ignore malformed line
      }
    }
  }
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  drainBuffer();
});

process.stdin.resume();
