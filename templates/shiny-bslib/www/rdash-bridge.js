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
    let toast = document.getElementById("rdash-toast");
    if (!toast) {
      toast = el("div", { id: "rdash-toast", class: "rdash-toast" });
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
    window.Shiny.setInputValue("rdash_submit_feedback", payload, { priority: "event" });
  }

  function setInspectMode(enabled) {
    state.inspectMode = enabled;
    document.body.classList.toggle("rdash-inspect-mode", enabled);
    const btn = document.getElementById("rdash-inspect-btn");
    if (btn) btn.classList.toggle("active", enabled);
    if (enabled) showToast("Inspect Mode ON: click any card to comment (Esc to cancel)");
  }

  function closePanels() {
    const composer = document.getElementById("rdash-composer-panel");
    const feed = document.getElementById("rdash-feed-panel");
    if (composer) composer.classList.add("hidden");
    if (feed) feed.classList.add("hidden");
  }

  function openComposer(target) {
    closePanels();
    state.activeTarget = target;
    const panel = document.getElementById("rdash-composer-panel");
    const chip = document.getElementById("rdash-composer-chip");
    const selHint = document.getElementById("rdash-composer-sel-hint");
    const textarea = document.getElementById("rdash-composer-input");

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
    const body = document.getElementById("rdash-feed-body");
    if (!body) return;
    body.innerHTML = "";

    if (!state.feedItems || state.feedItems.length === 0) {
      body.appendChild(el("div", { class: "rdash-hint" }, [
        "No agent notes yet. Click 'Comment' on any card, press Alt+A to inspect, or brush points on a chart and click 'Pin Selection'."
      ]));
      return;
    }

    const items = [...state.feedItems].reverse();
    items.forEach((item) => {
      const status = item.status === "resolved" ? "resolved" : "pending";
      const label = item.card_id ? `#${item.card_id}` : (item.type || "note");
      const children = [
        el("div", { class: "rdash-feed-head" }, [
          el("span", {}, [label]),
          el("span", { class: `rdash-status-tag ${status}` }, [status])
        ]),
        el("div", { class: "rdash-feed-msg" }, [item.message || "(no message)"])
      ];
      if (item.resolution_note) {
        children.push(el("div", { class: "rdash-feed-note" }, ["Agent: " + item.resolution_note]));
      }
      body.appendChild(el("div", { class: `rdash-feed-item ${status}` }, children));
    });
  }

  function updateHudBadges() {
    const pinBtn = document.getElementById("rdash-pin-btn");
    const badge = document.getElementById("rdash-pending-badge");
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
    const root = document.getElementById("rdash-hud-root");
    if (!root || root.dataset.mounted === "true") return;
    root.dataset.mounted = "true";

    const pill = el("div", { class: "rdash-pill" }, [
      el("span", { class: "rdash-dot", title: "Connected to r-dash bridge" }),
      el("span", { class: "rdash-pill-label" }, ["Agent Bridge"]),
      el("button", {
        id: "rdash-pin-btn",
        type: "button",
        class: "rdash-btn rdash-btn-accent",
        style: "display:none",
        onclick: () => openComposer({ type: "selection_pin", card_id: null })
      }, ["Pin Selection"]),
      el("button", {
        id: "rdash-inspect-btn",
        type: "button",
        class: "rdash-btn",
        title: "Click any card to annotate (Alt+A)",
        onclick: () => setInspectMode(!state.inspectMode)
      }, ["Inspect"]),
      el("button", {
        id: "rdash-note-btn",
        type: "button",
        class: "rdash-btn",
        onclick: () => openComposer({ type: "dashboard_note", card_id: null })
      }, ["Note"]),
      el("button", {
        id: "rdash-feed-btn",
        type: "button",
        class: "rdash-btn",
        onclick: () => {
          const feed = document.getElementById("rdash-feed-panel");
          const isHidden = feed.classList.contains("hidden");
          closePanels();
          if (isHidden) {
            renderFeedPanel();
            feed.classList.remove("hidden");
          }
        }
      }, [
        "Queue",
        el("span", { id: "rdash-pending-badge", class: "rdash-badge hidden" }, ["0"])
      ])
    ]);

    const composerPanel = el("div", { id: "rdash-composer-panel", class: "rdash-panel hidden" }, [
      el("div", { class: "rdash-panel-header" }, [
        el("span", {}, ["Send Context to Agent"]),
        el("button", { type: "button", class: "rdash-panel-close", onclick: closePanels }, ["\u00d7"])
      ]),
      el("div", { class: "rdash-panel-body" }, [
        el("div", { id: "rdash-composer-chip", class: "rdash-meta-chip" }, ["dashboard-wide note"]),
        el("textarea", {
          id: "rdash-composer-input",
          class: "rdash-textarea",
          placeholder: "Describe what to change, investigate, or add (e.g. 'Switch y-axis to log scale' or 'Why are these brushed points outliers?')..."
        }),
        el("div", { class: "rdash-actions-row" }, [
          el("span", { id: "rdash-composer-sel-hint", class: "rdash-hint" }, ["Includes current sidebar filters"]),
          el("button", {
            type: "button",
            class: "rdash-submit-btn",
            onclick: submitComposer
          }, ["Send to Agent"])
        ])
      ])
    ]);

    const feedPanel = el("div", { id: "rdash-feed-panel", class: "rdash-panel hidden" }, [
      el("div", { class: "rdash-panel-header" }, [
        el("span", {}, ["Agent Feedback Queue"]),
        el("button", { type: "button", class: "rdash-panel-close", onclick: closePanels }, ["\u00d7"])
      ]),
      el("div", { id: "rdash-feed-body", class: "rdash-panel-body" }, [])
    ]);

    root.appendChild(composerPanel);
    root.appendChild(feedPanel);
    root.appendChild(pill);

    const textarea = document.getElementById("rdash-composer-input");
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
    const textarea = document.getElementById("rdash-composer-input");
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
    showToast("Sent to agent bridge (.rdash/feedback.jsonl)");
  }

  // Global event handlers for Inspect Mode, card Comment buttons, and Error Flag buttons
  document.addEventListener("click", (e) => {
    const errBtn = e.target.closest("[data-rdash-error-card]");
    if (errBtn) {
      e.preventDefault();
      e.stopPropagation();
      sendFeedback({
        type: "error_report",
        card_id: errBtn.getAttribute("data-rdash-error-card"),
        message: "Please fix render error: " + (errBtn.getAttribute("data-rdash-error-msg") || "")
      });
      showToast("Error reported to agent!");
      return;
    }

    const commentBtn = e.target.closest("[data-rdash-trigger]");
    if (commentBtn) {
      e.preventDefault();
      e.stopPropagation();
      const card = commentBtn.closest("[data-rdash-id]");
      openComposer({
        type: "card_comment",
        card_id: card ? card.getAttribute("data-rdash-id") : commentBtn.getAttribute("data-rdash-trigger"),
        card_title: card ? card.getAttribute("data-rdash-title") : null,
        source_hint: card ? card.getAttribute("data-rdash-source") : null
      });
      return;
    }

    if (state.inspectMode) {
      if (e.target.closest("#rdash-hud-root")) return;
      const card = e.target.closest("[data-rdash-id]");
      if (card) {
        e.preventDefault();
        e.stopPropagation();
        openComposer({
          type: "card_comment",
          card_id: card.getAttribute("data-rdash-id"),
          card_title: card.getAttribute("data-rdash-title"),
          source_hint: card.getAttribute("data-rdash-source")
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
    window.Shiny.addCustomMessageHandler("rdash_selection_sync", (msg) => {
      state.selectionCount = Number(msg && msg.total_selected ? msg.total_selected : 0);
      state.selectionWidgets = (msg && msg.widgets) || [];
      updateHudBadges();
    });
    window.Shiny.addCustomMessageHandler("rdash_feedback_sync", (msg) => {
      state.pendingCount = Number(msg && msg.pending_count ? msg.pending_count : 0);
      state.feedItems = (msg && Array.isArray(msg.items)) ? msg.items : [];
      updateHudBadges();
      const feed = document.getElementById("rdash-feed-panel");
      if (feed && !feed.classList.contains("hidden")) {
        renderFeedPanel();
      }
    });
    window.Shiny.addCustomMessageHandler("rdash_feedback_ack", () => {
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
