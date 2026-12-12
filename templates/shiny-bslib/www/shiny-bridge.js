(function () {
  "use strict";

  const state = {
    inspectMode: false,
    selectionCount: 0,
    selectionWidgets: [],
    pendingCount: 0,
    feedItems: [],
    activeTarget: null
  };

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (k === "class") node.className = v;
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      });
    }
    (children || []).forEach((c) => {
      if (typeof c === "string") node.appendChild(document.createTextNode(c));
      else if (c) node.appendChild(c);
    });
    return node;
  }

  function showToast(msg) {
    let toast = document.getElementById("shiny-bridge-toast");
    if (!toast) {
      toast = el("div", { id: "shiny-bridge-toast", class: "shiny-bridge-toast" });
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function sendFeedback(payload) {
    if (!window.Shiny || typeof window.Shiny.setInputValue !== "function") {
      showToast("Waiting for Shiny connection...");
      return;
    }
    window.Shiny.setInputValue("shiny_bridge_submit_feedback", payload, { priority: "event" });
  }

  function setInspectMode(enabled) {
    state.inspectMode = enabled;
    document.body.classList.toggle("shiny-bridge-inspect-mode", enabled);
    const btn = document.getElementById("shiny-bridge-inspect-btn");
    if (btn) btn.classList.toggle("active", enabled);
    if (enabled) showToast("Inspect Mode ON: click any card to comment (Esc to cancel)");
  }

  function closePanels() {
    const composer = document.getElementById("shiny-bridge-composer-panel");
    const feed = document.getElementById("shiny-bridge-feed-panel");
    if (composer) composer.classList.add("hidden");
    if (feed) feed.classList.add("hidden");
  }

  function openComposer(target) {
    closePanels();
    state.activeTarget = target;
    const panel = document.getElementById("shiny-bridge-composer-panel");
    const chip = document.getElementById("shiny-bridge-composer-chip");
    const selHint = document.getElementById("shiny-bridge-composer-sel-hint");
    const textarea = document.getElementById("shiny-bridge-composer-input");

    if (target && target.card_id) {
      chip.textContent = `card: ${target.card_id}` + (target.source_hint ? ` (${target.source_hint})` : "");
    } else if (target && target.type === "selection_pin") {
      chip.textContent = `pinned selection (${state.selectionCount} records)`;
    } else {
      chip.textContent = "dashboard-wide note";
    }

    selHint.textContent = state.selectionCount > 0
      ? `Includes ${state.selectionCount} selected record(s) + active filters`
      : "Includes current sidebar filters";

    textarea.value = target && target.prefill ? target.prefill : "";
    panel.classList.remove("hidden");
    setTimeout(() => textarea.focus(), 20);
  }

  function renderFeedPanel() {
    const body = document.getElementById("shiny-bridge-feed-body");
    if (!body) return;
    body.innerHTML = "";

    if (!state.feedItems || state.feedItems.length === 0) {
      body.appendChild(el("div", { class: "shiny-bridge-hint" }, [
        "No agent notes yet. Click 'Comment' on any card, press Alt+A to inspect, or brush points on a chart and click 'Pin Selection'."
      ]));
      return;
    }

    const items = [...state.feedItems].reverse();
    items.forEach((item) => {
      const status = item.status === "resolved" ? "resolved" : "pending";
      const label = item.card_id ? `#${item.card_id}` : (item.type || "note");
      const children = [
        el("div", { class: "shiny-bridge-feed-head" }, [
          el("span", {}, [label]),
          el("span", { class: `shiny-bridge-status-tag ${status}` }, [status])
        ]),
        el("div", { class: "shiny-bridge-feed-msg" }, [item.message || "(no message)"])
      ];
      if (item.resolution_note) {
        children.push(el("div", { class: "shiny-bridge-feed-note" }, ["Agent: " + item.resolution_note]));
      }
      body.appendChild(el("div", { class: `shiny-bridge-feed-item ${status}` }, children));
    });
  }

  function updateHudBadges() {
    const pinBtn = document.getElementById("shiny-bridge-pin-btn");
    const badge = document.getElementById("shiny-bridge-pending-badge");
    if (pinBtn) {
      if (state.selectionCount > 0) {
        pinBtn.textContent = `Pin Selection (${state.selectionCount})`;
        pinBtn.style.display = "inline-flex";
      } else {
        pinBtn.style.display = "none";
      }
    }
    if (badge) {
      badge.textContent = String(state.pendingCount);
      badge.classList.toggle("hidden", state.pendingCount <= 0);
    }
  }

  function mountHud() {
    const root = document.getElementById("shiny-bridge-hud-root");
    if (!root || root.dataset.mounted === "true") return;
    root.dataset.mounted = "true";

    const pill = el("div", { class: "shiny-bridge-pill" }, [
      el("span", { class: "shiny-bridge-dot", title: "Connected to shiny-bridge" }),
      el("span", { class: "shiny-bridge-pill-label" }, ["Agent Bridge"]),
      el("button", {
        id: "shiny-bridge-pin-btn",
        type: "button",
        class: "shiny-bridge-btn shiny-bridge-btn-accent",
        style: "display:none",
        onclick: () => openComposer({ type: "selection_pin", card_id: null })
      }, ["Pin Selection"]),
      el("button", {
        id: "shiny-bridge-inspect-btn",
        type: "button",
        class: "shiny-bridge-btn",
        title: "Click any card to annotate (Alt+A)",
        onclick: () => setInspectMode(!state.inspectMode)
      }, ["Inspect"]),
      el("button", {
        id: "shiny-bridge-note-btn",
        type: "button",
        class: "shiny-bridge-btn",
        onclick: () => openComposer({ type: "dashboard_note", card_id: null })
      }, ["Note"]),
      el("button", {
        id: "shiny-bridge-feed-btn",
        type: "button",
        class: "shiny-bridge-btn",
        onclick: () => {
          const feed = document.getElementById("shiny-bridge-feed-panel");
          const isHidden = feed.classList.contains("hidden");
          closePanels();
          if (isHidden) {
            renderFeedPanel();
            feed.classList.remove("hidden");
          }
        }
      }, [
        "Queue",
        el("span", { id: "shiny-bridge-pending-badge", class: "shiny-bridge-badge hidden" }, ["0"])
      ])
    ]);

    const composerPanel = el("div", { id: "shiny-bridge-composer-panel", class: "shiny-bridge-panel hidden" }, [
      el("div", { class: "shiny-bridge-panel-header" }, [
        el("span", {}, ["Send Context to Agent"]),
        el("button", { type: "button", class: "shiny-bridge-panel-close", onclick: closePanels }, ["\u00d7"])
      ]),
      el("div", { class: "shiny-bridge-panel-body" }, [
        el("div", { id: "shiny-bridge-composer-chip", class: "shiny-bridge-meta-chip" }, ["dashboard-wide note"]),
        el("textarea", {
          id: "shiny-bridge-composer-input",
          class: "shiny-bridge-textarea",
          placeholder: "Describe what to change, investigate, or add (e.g. 'Switch y-axis to log scale' or 'Why are these brushed points outliers?')..."
        }),
        el("div", { class: "shiny-bridge-actions-row" }, [
          el("span", { id: "shiny-bridge-composer-sel-hint", class: "shiny-bridge-hint" }, ["Includes current sidebar filters"]),
          el("button", {
            type: "button",
            class: "shiny-bridge-submit-btn",
            onclick: submitComposer
          }, ["Send to Agent"])
        ])
      ])
    ]);

    const feedPanel = el("div", { id: "shiny-bridge-feed-panel", class: "shiny-bridge-panel hidden" }, [
      el("div", { class: "shiny-bridge-panel-header" }, [
        el("span", {}, ["Agent Feedback Queue"]),
        el("button", { type: "button", class: "shiny-bridge-panel-close", onclick: closePanels }, ["\u00d7"])
      ]),
      el("div", { id: "shiny-bridge-feed-body", class: "shiny-bridge-panel-body" }, [])
    ]);

    root.appendChild(composerPanel);
    root.appendChild(feedPanel);
    root.appendChild(pill);

    const textarea = document.getElementById("shiny-bridge-composer-input");
    textarea.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        submitComposer();
      } else if (e.key === "Escape") {
        closePanels();
      }
    });
  }

  function submitComposer() {
    const textarea = document.getElementById("shiny-bridge-composer-input");
    const msg = (textarea.value || "").trim();
    if (!msg) {
      showToast("Enter a message before sending.");
      return;
    }
    const t = state.activeTarget || {};
    sendFeedback({
      type: t.type || "card_comment",
      card_id: t.card_id || null,
      card_title: t.card_title || null,
      source_hint: t.source_hint || null,
      message: msg
    });
    closePanels();
    setInspectMode(false);
    showToast("Sent to agent bridge (.shiny-bridge/feedback.jsonl)");
  }

  // Global event handlers for Inspect Mode, card Comment buttons, and Error Flag buttons
  document.addEventListener("click", (e) => {
    const errBtn = e.target.closest("[data-shiny-bridge-error-card]");
    if (errBtn) {
      e.preventDefault();
      e.stopPropagation();
      sendFeedback({
        type: "error_report",
        card_id: errBtn.getAttribute("data-shiny-bridge-error-card"),
        message: "Please fix render error: " + (errBtn.getAttribute("data-shiny-bridge-error-msg") || "")
      });
      showToast("Error reported to agent!");
      return;
    }

    const commentBtn = e.target.closest("[data-shiny-bridge-trigger]");
    if (commentBtn) {
      e.preventDefault();
      e.stopPropagation();
      const card = commentBtn.closest("[data-shiny-bridge-id]");
      openComposer({
        type: "card_comment",
        card_id: card ? card.getAttribute("data-shiny-bridge-id") : commentBtn.getAttribute("data-shiny-bridge-trigger"),
        card_title: card ? card.getAttribute("data-shiny-bridge-title") : null,
        source_hint: card ? card.getAttribute("data-shiny-bridge-source") : null
      });
      return;
    }

    if (state.inspectMode) {
      if (e.target.closest("#shiny-bridge-hud-root")) return;
      const card = e.target.closest("[data-shiny-bridge-id]");
      if (card) {
        e.preventDefault();
        e.stopPropagation();
        openComposer({
          type: "card_comment",
          card_id: card.getAttribute("data-shiny-bridge-id"),
          card_title: card.getAttribute("data-shiny-bridge-title"),
          source_hint: card.getAttribute("data-shiny-bridge-source")
        });
      }
    }
  }, true);

  document.addEventListener("keydown", (e) => {
    if (e.altKey && (e.key === "a" || e.key === "A")) {
      e.preventDefault();
      setInspectMode(!state.inspectMode);
    } else if (e.key === "Escape") {
      if (state.inspectMode) setInspectMode(false);
      closePanels();
    }
  });

  function bindShinyHandlers() {
    if (!window.Shiny || !window.Shiny.addCustomMessageHandler) return;
    window.Shiny.addCustomMessageHandler("shiny_bridge_selection_sync", (msg) => {
      state.selectionCount = Number(msg && msg.total_selected ? msg.total_selected : 0);
      state.selectionWidgets = (msg && msg.widgets) || [];
      updateHudBadges();
    });
    window.Shiny.addCustomMessageHandler("shiny_bridge_feedback_sync", (msg) => {
      state.pendingCount = Number(msg && msg.pending_count ? msg.pending_count : 0);
      state.feedItems = (msg && Array.isArray(msg.items)) ? msg.items : [];
      updateHudBadges();
      const feed = document.getElementById("shiny-bridge-feed-panel");
      if (feed && !feed.classList.contains("hidden")) {
        renderFeedPanel();
      }
    });
    window.Shiny.addCustomMessageHandler("shiny_bridge_feedback_ack", () => {
      updateHudBadges();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      mountHud();
      bindShinyHandlers();
    });
  } else {
    mountHud();
    bindShinyHandlers();
  }
})();
