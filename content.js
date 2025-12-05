// content.js

// SKIP if running inside an iframe (embedded in Gmail, Google Calendar, etc.)
if (window.self !== window.top) {
  console.log("[CONTENT] Skipping panel creation inside iframe");
  // Still handle messages for inline transformations, but don't create panel
}

// GLOBAL: Store the panel reference to prevent duplicates
let globalPanel = null;

// Clean up any old panel when the content script is re-injected
(function cleanupOldPanel() {
  const old = document.getElementById("ai-text-assistant-panel");
  if (old) {
    old.remove();
  }
  globalPanel = null;
})();

console.log("[CONTENT] Text Assistant loaded on", window.location.href);

const PRIMARY_COLOR = "#1E70AF";
const PRIMARY_BORDER = "#135583";
const PRIMARY_DARK = "#155c8d";
const PRIMARY_TEXT = "#f8fafc";
const ACTION_DEFAULT_BG = "#e5e7eb";
const ACTION_DEFAULT_BORDER = "#d1d5db";
const ACTION_DEFAULT_TEXT = "#111827";

// These are API model IDs + nice labels
const MODEL_OPTIONS = [
  { id: "gpt-5", label: "GPT-5 (intelligent reasoning)", provider: "openai" },
  { id: "gpt-5-mini", label: "GPT-5 mini (fast & efficient)", provider: "openai" },
  { id: "gpt-5-nano", label: "GPT-5 nano (fastest & cheapest)", provider: "openai" },
  { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5 (fast, default)", provider: "claude" },
  { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5 (balanced)", provider: "claude" },
  { id: "claude-opus-4-1", label: "Claude Opus 4.1 (creative)", provider: "claude" }
];

const PROVIDER_LABELS = {
  openai: "OpenAI",
  claude: "Claude"
};

const QUICK_FIXES = [
  { mode: "grammar", label: "Proofread" },
  { mode: "rephrase", label: "Rephrase" },
  { mode: "paraphrase", label: "Paraphrase" },
  { mode: "bullets", label: "Bulletize" },
  { mode: "expand", label: "Expand" },
  { mode: "shorten", label: "Shorten" },
  { mode: "summarize", label: "Summarize" }
];

const TONE_FORMAT = [
  { mode: "formal", label: "Formal" },
  { mode: "neutral", label: "Neutral" },
  { mode: "friendly", label: "Friendly" },
  { mode: "scientific", label: "Scientific" },
  { mode: "casual", label: "Casual" },
  { mode: "email", label: "Emailify" }
];

function getModelMeta(modelId) {
  return MODEL_OPTIONS.find(opt => opt.id === modelId) || null;
}

function getProviderForModel(modelId) {
  const meta = MODEL_OPTIONS.find(opt => opt.id === modelId);
  return meta ? meta.provider : "openai";
}

function getProviderDisplayName(provider) {
  return PROVIDER_LABELS[provider] || "OpenAI";
}

function hasApiKeyForProvider(provider) {
  if (provider === "claude") return Boolean(claudeApiKey);
  return Boolean(openAiApiKey);
}

function refreshModelSelectOptions(modelSelect) {
  if (!modelSelect) return;
  modelSelect.innerHTML = "";

  // Only show models for which we have a key
  const available = MODEL_OPTIONS.filter(opt => {
    if (opt.provider === "claude") return !!claudeApiKey;
    return !!openAiApiKey;
  });

  if (available.length === 0) {
    modelSelect.disabled = true;
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Add an API key to enable models";
    placeholder.disabled = true;
    modelSelect.appendChild(placeholder);
    modelSelect.value = "";
    currentModel = "";
    return;
  }

  modelSelect.disabled = false;
  available.forEach(opt => {
    const option = document.createElement("option");
    option.value = opt.id;
    option.textContent = opt.label;
    modelSelect.appendChild(option);
  });

  if (!available.some(opt => opt.id === currentModel)) {
    currentModel = available[0].id;
    currentProvider = available[0].provider;
  } else {
    currentProvider = getProviderForModel(currentModel);
  }

  modelSelect.value = currentModel;
}

// default to gpt-5 mini for faster responses
let currentModel = "gpt-5-mini";
let currentProvider = getProviderForModel(currentModel);
let openAiApiKey = "";
let claudeApiKey = "";

let lastRange = null;
let lastOriginalText = "";
let lastMode = "";
let lastUserPrompt = null;

// SINGLE global flag used everywhere
let isMinimized = false;

// ------------------ Selection tracking ------------------

function saveSelection() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;

  const text = sel.toString();
  if (!text || !text.trim()) return;

  lastRange = sel.getRangeAt(0).cloneRange();
}

document.addEventListener("mouseup", saveSelection);
document.addEventListener("keyup", saveSelection);
document.addEventListener("selectionchange", saveSelection);

function getCurrentTextAndRange() {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && sel.toString().trim()) {
    return {
      text: sel.toString(),
      range: sel.getRangeAt(0).cloneRange()
    };
  }
  if (lastRange) {
    const tempSel = window.getSelection();
    tempSel.removeAllRanges();
    tempSel.addRange(lastRange);
    return {
      text: tempSel.toString(),
      range: lastRange.cloneRange()
    };
  }
  return { text: "", range: null };
}

// ------------------ Inline custom (separate // line) ------------------

function parseInlineCustomBlock(text) {
  const lines = text.split(/\r?\n/);
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("//")) {
      idx = i;
      break;
    }
  }
  if (idx === -1) return null;

  const textLines = lines.slice(0, idx);
  const instrLine = lines[idx].replace(/^\/\/\s*/, "");

  const textForModel = textLines.join("\n").trim();
  const instruction = instrLine.trim();

  if (!textForModel || !instruction) return null;

  return { textForModel, instruction };
}

// ------------------ HTML helper to preserve layout ------------------

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Convert plain text with \n and "- " bullets into HTML fragment
function textToHtmlFragment(text, range, wrapperStyle = "") {
  const lines = text.split(/\r?\n/);
  const parts = [];
  let inList = false;

  for (let rawLine of lines) {
    const line = rawLine.replace(/\s+$/g, ""); // trim right
    const trimmed = line.trim();

    // Bullet lines: "- text", "* text", "• text"
    const bulletMatch = /^[-*•]\s+(.*)$/.exec(trimmed);

    if (bulletMatch) {
      const content = bulletMatch[1];
      if (!inList) {
        parts.push("<ul>");
        inList = true;
      }
      parts.push("<li>" + escapeHtml(content) + "</li>");
      continue;
    }

    // If we were in a list and now line is not a bullet → close list
    if (inList) {
      parts.push("</ul>");
      inList = false;
    }

    // Empty line → add a <br> for spacing
    if (!trimmed) {
      parts.push("<br>");
      continue;
    }

    // Normal line → simple paragraph
    parts.push("<p>" + escapeHtml(line) + "</p>");
  }

  if (inList) {
    parts.push("</ul>");
  }

  let html = parts.join("");
  if (wrapperStyle && wrapperStyle.trim().length > 0) {
    html = `<div style="${wrapperStyle}">${html}</div>`;
  }
  return range.createContextualFragment(html);
}

function getSelectionStyle(range) {
  if (!range) return "";
  let contextNode = range.startContainer;
  if (contextNode && contextNode.nodeType === Node.TEXT_NODE) {
    contextNode = contextNode.parentElement;
  }
  if (!contextNode || !contextNode.ownerDocument) return "";
  const computed = contextNode.ownerDocument.defaultView.getComputedStyle(contextNode);
  if (!computed) return "";
  const props = [
    "fontFamily",
    "fontSize",
    "fontWeight",
    "color",
    "lineHeight"
  ];
  const styleParts = [];
  props.forEach(prop => {
    const val = computed[prop];
    if (val) {
      const cssProp = prop.replace(/[A-Z]/g, m => "-" + m.toLowerCase());
      styleParts.push(`${cssProp}:${val}`);
    }
  });
  return styleParts.join("; ");
}

// ------------------ Right-side panel UI ------------------

function createPanel() {
  // Skip panel creation if inside iframe
  if (window.self !== window.top) {
    console.log("[CONTENT] Panel creation skipped (inside iframe)");
    return null;
  }

  // If panel already exists in DOM, return it (don't create a new one)
  if (globalPanel) return globalPanel;
  
  const existing = document.getElementById("ai-text-assistant-panel");
  if (existing) {
    globalPanel = existing;
    return globalPanel;
  }

  let panel = document.createElement("div");
  panel.id = "ai-text-assistant-panel";
  panel.style.position = "fixed";
  panel.style.top = "80px";
  panel.style.right = "20px";
  panel.style.zIndex = "999999";
  panel.style.width = "410px";  
  panel.style.maxHeight = "80vh";
  panel.style.background = "white";
  panel.style.borderRadius = "10px";
  panel.style.boxShadow = "0 8px 24px rgba(15,23,42,0.35)";
  panel.style.fontFamily = "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  panel.style.fontSize = "14px";
  panel.style.display = "flex";
  panel.style.flexDirection = "column";
  panel.style.overflow = "hidden";

  panel.innerHTML = `
    <div id="ai-header-bar" style="
      display:flex;
      align-items:center;
      justify-content:space-between;
      padding:6px 10px;
      background:${PRIMARY_COLOR};
      color:white;
      font-size:14px;
      box-sizing:border-box;
      cursor:default;
    ">
      <div id="ai-header-left" style="display:flex; align-items:center; gap:6px;">
        <img id="ai-header-icon" style="width:18px; height:18px; border-radius:50%; object-fit:cover; background:${PRIMARY_COLOR}; display:block;" />
        <span id="ai-header-title" style="font-weight:600; color:#ffffff;">Text Assistant</span>
      </div>
      <div id="ai-header-right" style="display:flex; align-items:center; gap:4px;">
        <select id="ai-model-select" style="
          font-size:12px;
          border-radius:6px;
          border:1px solid ${PRIMARY_BORDER};
          padding:3px 6px;
          background:${PRIMARY_DARK};
          color:${PRIMARY_TEXT};
        "></select>
        <button id="ai-settings-btn" title="Settings" style="
          border:none;
          background:transparent;
          color:#f8fafc;
          cursor:pointer;
          font-size:16px;
          width:24px;
          height:24px;
          display:flex;
          align-items:center;
          justify-content:center;
        ">⚙</button>
        <button id="ai-minimize-btn" style="
          border:none;
          background:transparent;
          color:#9ca3af;
          cursor:pointer;
          font-size:14px;
        ">—</button>
      </div>
    </div>

    <div id="ai-panel-body" style="
      padding:8px;
      display:flex;
      flex-direction:column;
      gap:6px;
      background:#f9fafb;
    ">

      <!-- API key box: TWO inputs, TWO save buttons -->
      <div id="ai-api-key-box" style="
        padding:8px;
        border-radius:8px;
        background:${PRIMARY_COLOR};
        color:${PRIMARY_TEXT};
        font-size:14px;
        border:1px solid ${PRIMARY_BORDER};
      ">
        <div style="margin-bottom:6px; font-weight:500; color:#ffffff;">API keys (stored locally)</div>

        <div style="margin-bottom:8px;">
          <div style="font-size:12px; opacity:0.9; margin-bottom:4px;">OpenAI (ChatGPT) API key</div>
          <input id="ai-openai-key-input" type="password" placeholder="sk-... paste your OpenAI key"
            style="width:100%; box-sizing:border-box; padding:5px 8px; font-size:14px; margin-bottom:6px; border-radius:6px; border:1px solid ${PRIMARY_BORDER}; background:${PRIMARY_DARK}; color:${PRIMARY_TEXT};">
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:14px;">
            <button id="ai-openai-key-save-btn" style="
              border-radius:9999px;
              border:1px solid ${PRIMARY_COLOR};
              padding:4px 12px;
              font-size:14px;
              background:#ffffff;
              color:${PRIMARY_COLOR};
              cursor:pointer;
              font-weight:600;
            ">Save key</button>
            <span id="ai-openai-key-status" style="font-size:12px; opacity:0.8;">Not set</span>
          </div>
        </div>

        <div>
          <div style="font-size:12px; opacity:0.9; margin-bottom:4px;">Claude (Anthropic) API key</div>
          <input id="ai-claude-key-input" type="password" placeholder="sk-ant-... paste your Claude key"
            style="width:100%; box-sizing:border-box; padding:5px 8px; font-size:14px; margin-bottom:6px; border-radius:6px; border:1px solid ${PRIMARY_BORDER}; background:${PRIMARY_DARK}; color:${PRIMARY_TEXT};">
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:14px;">
            <button id="ai-claude-key-save-btn" style="
              border-radius:9999px;
              border:1px solid ${PRIMARY_COLOR};
              padding:4px 12px;
              font-size:14px;
              background:#ffffff;
              color:${PRIMARY_COLOR};
              cursor:pointer;
              font-weight:600;
            ">Save key</button>
            <span id="ai-claude-key-status" style="font-size:12px; opacity:0.8;">Not set</span>
          </div>
        </div>
      </div>

      <div id="ai-tab-container" style="margin-top:6px;">
        <div id="ai-tab-buttons" style="display:flex; margin-bottom:6px; border-bottom:1px solid #d1d5db;">
          <button class="ai-tab-btn" data-tab="quick" style="flex:1;">Quick fixes</button>
          <button class="ai-tab-btn" data-tab="tone" style="flex:1;">Tone & format</button>
          <button class="ai-tab-btn" data-tab="custom" style="flex:1;">Custom</button>
        </div>
        <div id="ai-tab-panels">
          <div class="ai-tab-panel" data-tab="quick" style="display:none;">
            <div id="ai-quick-buttons" class="ai-action-group" style="display:flex; flex-wrap:wrap; gap:4px;"></div>
          </div>
          <div class="ai-tab-panel" data-tab="tone" style="display:none;">
            <div id="ai-tone-buttons" class="ai-action-group" style="display:flex; flex-wrap:wrap; gap:4px;"></div>
          </div>
          <div class="ai-tab-panel" data-tab="custom" style="display:none; padding:10px; border-radius:8px; background:white; border:1px solid #d1d5db;">
            <div style="font-size:14px; color:#1f2937; margin-bottom:6px; font-weight:600;">Custom instructions</div>
            <textarea id="ai-custom-input" rows="3" placeholder="Paste text + optional // instruction"
              style="width:100%; box-sizing:border-box; padding:8px 10px; font-size:14px; margin-bottom:8px; border-radius:6px; border:1px solid #cbd5f5; background:#f8fafc; resize:vertical; min-height:80px;"></textarea>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button id="ai-custom-run-btn" class="ai-primary-btn" style="flex:1; min-width:140px;">Run custom prompt</button>
              <button id="ai-inline-run-btn" class="ai-primary-outline-btn" style="flex:1; min-width:140px;">Run // inline text</button>
            </div>
            <div style="margin-top:6px; font-size:12px; color:#475569;">
              Inline example:<br>
              Line 1<br>Line 2<br>// make this more polite and 30% shorter
            </div>
          </div>
        </div>
      </div>

      <div style="font-size:14px; color:#4b5563; margin-top:2px;">Original selection:</div>
      <textarea id="ai-original" readonly
        style="width:100%; height:70px; box-sizing:border-box; font-size:14px; font-family:inherit; border-radius:6px; border:1px solid #e5e7eb; padding:4px; background:white;"></textarea>

      <div style="font-size:14px; color:#4b5563; margin-top:2px;">Suggestion (editable):</div>
      <textarea id="ai-suggestion"
        style="width:100%; height:110px; box-sizing:border-box; font-size:14px; font-family:inherit; border-radius:6px; border:1px solid #e5e7eb; padding:4px; background:white;"></textarea>

      <div style="display:flex; justify-content:flex-end; gap:6px; margin-top:4px;">
        <button id="ai-apply-btn"  class="ai-main-btn">Apply</button>
        <button id="ai-regenerate-btn" class="ai-ghost-btn">Regenerate</button>
        <button id="ai-clear-btn" class="ai-ghost-btn">Clear</button>
      </div>
    </div>
  `;

  const renderActionGroup = (container, actions) => {
    if (!container) return;
    container.innerHTML = "";
    actions.forEach(action => {
      const btn = document.createElement("button");
      btn.className = "ai-action-btn";
      btn.dataset.mode = action.mode;
      btn.textContent = action.label;
      container.appendChild(btn);
    });
  };

  renderActionGroup(panel.querySelector("#ai-quick-buttons"), QUICK_FIXES);
  renderActionGroup(panel.querySelector("#ai-tone-buttons"), TONE_FORMAT);

  // Style buttons + hover
  const styleButtons = () => {
    // ===== TAB BUTTONS (Quick fixes, Tone & format, Custom) =====
    const tabButtons = panel.querySelectorAll(".ai-tab-btn");
    tabButtons.forEach(btn => {
      btn.style.border = "none";
      btn.style.borderRadius = "0";
      btn.style.padding = "8px 12px";
      btn.style.background = "#f3f4f6";
      btn.style.cursor = "pointer";
      btn.style.fontSize = "13px";
      btn.style.color = "#475569";
      btn.style.fontWeight = "500";
      btn.style.borderBottom = "2px solid transparent";
      btn.style.transition = "all 0.2s ease";

      btn.addEventListener("mouseenter", () => {
        btn.style.background = "#e5e7eb";
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = "#f3f4f6";
      });
    });

    // ===== ACTION BUTTONS (Proofread, Rephrase, etc.) =====
    const actionButtons = panel.querySelectorAll(".ai-action-btn");
    actionButtons.forEach(btn => {
      btn.dataset.active = "false";
      btn.style.border = `1px solid #cbd5e1`;
      btn.style.borderRadius = "6px";
      btn.style.padding = "6px 12px";
      btn.style.background = "#ffffff";
      btn.style.cursor = "pointer";
      btn.style.fontSize = "13px";
      btn.style.color = "#334155";
      btn.style.fontWeight = "500";
      btn.style.transition = "all 0.2s ease";

      btn.addEventListener("mouseenter", () => {
        if (btn.dataset.active !== "true") {
          btn.style.background = "#e0f2ff";
          btn.style.borderColor = PRIMARY_COLOR;
          btn.style.color = PRIMARY_COLOR;
        }
      });
      btn.addEventListener("mouseleave", () => {
        if (btn.dataset.active !== "true") {
          btn.style.background = "#ffffff";
          btn.style.borderColor = "#cbd5e1";
          btn.style.color = "#334155";
        }
      });
    });

    const smallBtns = panel.querySelectorAll(".ai-small-btn");
    smallBtns.forEach(btn => {
      btn.style.border = "1px solid #cbd5e1";
      btn.style.borderRadius = "6px";
      btn.style.padding = "5px 10px";
      btn.style.background = "#ffffff";
      btn.style.cursor = "pointer";
      btn.style.fontSize = "12px";
      btn.style.color = "#334155";
      btn.style.fontWeight = "500";
      btn.style.transition = "all 0.2s ease";

      btn.addEventListener("mouseenter", () => {
        btn.style.background = "#f0f9ff";
        btn.style.borderColor = PRIMARY_COLOR;
        btn.style.color = PRIMARY_COLOR;
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = "#ffffff";
        btn.style.borderColor = "#cbd5e1";
        btn.style.color = "#334155";
      });
    });

    // ===== MAIN APPLY BUTTON =====
    const mainBtn = panel.querySelector("#ai-apply-btn");
    if (mainBtn) {
      mainBtn.style.border = "none";
      mainBtn.style.borderRadius = "6px";
      mainBtn.style.padding = "8px 16px";
      mainBtn.style.background = PRIMARY_COLOR;
      mainBtn.style.color = PRIMARY_TEXT;
      mainBtn.style.cursor = "pointer";
      mainBtn.style.fontSize = "13px";
      mainBtn.style.fontWeight = "600";
      mainBtn.style.transition = "all 0.2s ease";

      mainBtn.addEventListener("mouseenter", () => {
        mainBtn.style.background = PRIMARY_DARK;
        mainBtn.style.boxShadow = "0 2px 6px rgba(30, 112, 175, 0.3)";
      });
      mainBtn.addEventListener("mouseleave", () => {
        mainBtn.style.background = PRIMARY_COLOR;
        mainBtn.style.boxShadow = "none";
      });
    }

    // ===== GHOST BUTTONS (Regenerate, Clear) =====
    const ghostBtns = panel.querySelectorAll(".ai-ghost-btn");
    ghostBtns.forEach(btn => {
      btn.style.border = "1px solid #cbd5e1";
      btn.style.borderRadius = "6px";
      btn.style.padding = "8px 16px";
      btn.style.background = "#ffffff";
      btn.style.cursor = "pointer";
      btn.style.fontSize = "13px";
      btn.style.color = "#334155";
      btn.style.fontWeight = "500";
      btn.style.transition = "all 0.2s ease";

      btn.addEventListener("mouseenter", () => {
        btn.style.background = "#f0f9ff";
        btn.style.borderColor = PRIMARY_COLOR;
        btn.style.color = PRIMARY_COLOR;
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = "#ffffff";
        btn.style.borderColor = "#cbd5e1";
        btn.style.color = "#334155";
      });
    });

    // ===== PRIMARY BUTTONS (Run custom prompt, Run // inline text) =====
    const primaryBtns = panel.querySelectorAll(".ai-primary-btn");
    primaryBtns.forEach(btn => {
      btn.style.border = "none";
      btn.style.borderRadius = "6px";
      btn.style.padding = "10px 14px";
      btn.style.background = PRIMARY_COLOR;
      btn.style.color = PRIMARY_TEXT;
      btn.style.fontSize = "13px";
      btn.style.fontWeight = "600";
      btn.style.cursor = "pointer";
      btn.style.transition = "all 0.2s ease";

      btn.addEventListener("mouseenter", () => {
        btn.style.background = PRIMARY_DARK;
        btn.style.boxShadow = "0 2px 6px rgba(30, 112, 175, 0.3)";
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = PRIMARY_COLOR;
        btn.style.boxShadow = "none";
      });
    });

    // ===== PRIMARY OUTLINE BUTTONS =====
    const outlinePrimaryBtns = panel.querySelectorAll(".ai-primary-outline-btn");
    outlinePrimaryBtns.forEach(btn => {
      btn.style.border = `2px solid ${PRIMARY_COLOR}`;
      btn.style.borderRadius = "6px";
      btn.style.padding = "8px 12px";
      btn.style.background = "#ffffff";
      btn.style.color = PRIMARY_COLOR;
      btn.style.fontSize = "13px";
      btn.style.fontWeight = "600";
      btn.style.cursor = "pointer";
      btn.style.transition = "all 0.2s ease";

      btn.addEventListener("mouseenter", () => {
        btn.style.background = "#f0f9ff";
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = "#ffffff";
      });
    });
  };
  styleButtons();

  // Populate model select using the filtered list
  const modelSelect = panel.querySelector("#ai-model-select");
  refreshModelSelectOptions(modelSelect);

  document.body.appendChild(panel);
  globalPanel = panel;
  return panel;
}

// Highlight active mode button (blue) and reset others
function setActionButtonActive(modeOrNull) {
  const panel = createPanel();
  if (!panel) return; // Skip if no panel (inside iframe)
  
  const buttons = panel.querySelectorAll(".ai-action-btn");
  buttons.forEach(btn => {
    const thisMode = btn.getAttribute("data-mode");
    const active = modeOrNull && thisMode === modeOrNull;
    btn.dataset.active = active ? "true" : "false";
    if (active) {
      btn.style.background = PRIMARY_DARK;
      btn.style.color = PRIMARY_TEXT;
      btn.style.border = `1px solid ${PRIMARY_BORDER}`;
    } else {
      btn.style.background = ACTION_DEFAULT_BG;
      btn.style.color = ACTION_DEFAULT_TEXT;
      btn.style.border = `1px solid ${ACTION_DEFAULT_BORDER}`;
    }
  });
}

// ------------------ Apply to page (with layout) ------------------

function applySuggestion(suggestion) {
  // 1) If we are inside a textarea / text input → replace value (plain text)
  const active = document.activeElement;
  if (
    active &&
    (active.tagName === "TEXTAREA" ||
      (active.tagName === "INPUT" && active.type === "text"))
  ) {
    const start = active.selectionStart ?? 0;
    const end = active.selectionEnd ?? start;
    const value = active.value ?? "";
    
    // Replace and move cursor
    active.value = value.slice(0, start) + suggestion + value.slice(end);
    const newPos = start + suggestion.length;
    active.selectionStart = active.selectionEnd = newPos;
    
    // Trigger input event so undo stack works
    active.dispatchEvent(new Event("input", { bubbles: true }));
    
    console.log("[CONTENT] Textarea/input selection replaced.");
    return;
  }

  // 2) Rich editor / normal page → use execCommand for undo support
  if (!lastRange) {
    console.warn("[CONTENT] No stored selection range to replace.");
    return;
  }

  try {
    const sel = window.getSelection();
    if (!sel) return;

    // Set selection to our saved range
    sel.removeAllRanges();
    sel.addRange(lastRange);

    // Delete selected content (creates undo point)
    document.execCommand("delete", false);

    // Insert new content as plain text (creates undo point)
    document.execCommand("insertText", false, suggestion);

    console.log("[CONTENT] Rich text selection replaced (undo-able).");
  } catch (err) {
    console.error("[CONTENT] Failed to apply suggestion:", err);
  }

  lastRange = null;
}

// ------------------ Backend call ------------------

function ensurePanelExpanded() {
  const panel = createPanel();
  if (!panel) return panel; // Skip if no panel (inside iframe)
  
  if (window.aiPanelControls && typeof window.aiPanelControls.expandPanel === "function") {
    window.aiPanelControls.expandPanel();
  }
  return panel;
}

function showPanelMessage(original, message) {
  ensurePanelExpanded();
  updatePanelText(original, message);
}

async function runTransform(text, mode, userPrompt, options = {}) {
  const { autoApply = false } = options;

  const panel = createPanel();
  const suggestionArea = panel.querySelector("#ai-suggestion");
  const apiKeyBox = panel.querySelector("#ai-api-key-box");
  const openAiStatus = panel.querySelector("#ai-openai-key-status");
  const claudeStatus = panel.querySelector("#ai-claude-key-status");

  // Check if BOTH keys are missing
  if (!openAiApiKey && !claudeApiKey) {
    const message = "Please paste your OpenAI OR Claude API key and click 'Save key'. At least one key is required.";
    showPanelMessage(text, message);
    if (openAiStatus) openAiStatus.textContent = "OpenAI: Not set";
    if (openAiStatus) openAiStatus.style.color = "#fecaca";
    if (claudeStatus) claudeStatus.textContent = "Claude: Not set";
    if (claudeStatus) claudeStatus.style.color = "#fecaca";
    if (apiKeyBox) apiKeyBox.style.display = "block";
    return null;
  }

  // Infer provider from current model
  const selectedProvider = currentProvider || getProviderForModel(currentModel) || "openai";
  const providerKey = selectedProvider === "claude" ? claudeApiKey : openAiApiKey;

  // Require the correct key for selected provider
  if (!providerKey || !providerKey.trim()) {
    const providerName = selectedProvider === "claude" ? "Claude" : "OpenAI";
    const message = `Please paste your ${providerName} API key and click 'Save key'.`;
    showPanelMessage(text, message);
    if (selectedProvider === "claude" && claudeStatus) {
      claudeStatus.textContent = "Claude: Not set";
      claudeStatus.style.color = "#fecaca";
    }
    if (selectedProvider === "openai" && openAiStatus) {
      openAiStatus.textContent = "OpenAI: Not set";
      openAiStatus.style.color = "#fecaca";
    }
    if (apiKeyBox) apiKeyBox.style.display = "block";
    return null;
  }

  lastMode = mode === "custom_dialog_panel" ? "custom" :
             mode === "custom_inline"       ? "custom" :
             mode;
  lastOriginalText = text;
  lastUserPrompt = userPrompt || null;

  updatePanelText(text, "Loading suggestion…");

  const payload = {
    text,
    mode: lastMode,
    model: currentModel,
    provider: selectedProvider,
    api_key: providerKey
  };
  if (lastMode === "custom" && lastUserPrompt) {
    payload.user_prompt = lastUserPrompt;
  }

  try {
    const resp = await chrome.runtime.sendMessage({
      type: "AI_RUN_TRANSFORM",
      payload
    });

    if (!resp || resp.success !== true) {
      const errMsg = resp && resp.error ? resp.error : "No response from background script.";
      console.error("[CONTENT] Transform error:", errMsg);
      showPanelMessage(text, `Error: ${errMsg}`);
      return null;
    }

    const output = typeof resp.output === "string" ? resp.output.trim() : "";
    if (!output) {
      const fallbackMsg = "No text returned from the model. Check your API key or try again.";
      console.error("[CONTENT] Empty output received");
      showPanelMessage(text, fallbackMsg);
      return null;
    }

    const sanitizedOutput = output.replace(/—/g, "-");

    console.log("[CONTENT] Backend output:", sanitizedOutput);
    updatePanelText(text, sanitizedOutput);

    if (autoApply && sanitizedOutput) {
      applySuggestion(sanitizedOutput);
    }

    return sanitizedOutput;
  } catch (err) {
    console.error("[CONTENT] Message error:", err);
    const message = err && err.message ? err.message : "Error contacting background script.";
    showPanelMessage(text, message);
    return null;
  }
}

// ------------------ Panel handlers ------------------

function setupPanelHandlers() {
  const panel = createPanel();
  if (!panel) return; // Skip handler setup if no panel (inside iframe)
  
  const headerBar = panel.querySelector("#ai-header-bar");
  const minimizeBtn = panel.querySelector("#ai-minimize-btn");
  const body = panel.querySelector("#ai-panel-body");
  const originalArea = panel.querySelector("#ai-original");
  const suggestionArea = panel.querySelector("#ai-suggestion");
  const customInput = panel.querySelector("#ai-custom-input");
  const customRunBtn = panel.querySelector("#ai-custom-run-btn");
  const inlineRunBtn = panel.querySelector("#ai-inline-run-btn");
  const applyBtn = panel.querySelector("#ai-apply-btn");
  const regenBtn = panel.querySelector("#ai-regenerate-btn");
  const clearBtn = panel.querySelector("#ai-clear-btn");
  const modelSelect = panel.querySelector("#ai-model-select");
  const apiKeyBox = panel.querySelector("#ai-api-key-box");
  const headerTitle = panel.querySelector("#ai-header-title");
  const headerIcon = panel.querySelector("#ai-header-icon");
  const headerLeft = panel.querySelector("#ai-header-left");
  const headerRight = panel.querySelector("#ai-header-right");
  const settingsBtn = panel.querySelector("#ai-settings-btn");
  const defaultIconSrc = chrome.runtime.getURL("icons/text-assistant-white.png");
  const bubbleIconSrc = chrome.runtime.getURL("icons/text-assistant.png");

  // NEW: API key controls (prevent runtime errors if missing earlier)
  const openAiKeyInput = panel.querySelector("#ai-openai-key-input");
  const openAiSaveBtn = panel.querySelector("#ai-openai-key-save-btn");
  const openAiStatus = panel.querySelector("#ai-openai-key-status");
  const claudeKeyInput = panel.querySelector("#ai-claude-key-input");
  const claudeSaveBtn = panel.querySelector("#ai-claude-key-save-btn");
  const claudeStatus = panel.querySelector("#ai-claude-key-status");

  // State used by minimize/expand and drag
  let previousPanelStyles = null;
  let suppressClick = false;
  let forceShowApiBox = false;
  let isDragging = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  // Helpers that were referenced but not defined
  function applyHeaderTitleVisibility() {
    if (!headerTitle) return;
    if (isMinimized) {
      headerTitle.textContent = "";
      headerTitle.style.display = "none";
      headerTitle.style.width = "0";
      headerTitle.style.height = "0";
      headerTitle.style.overflow = "hidden";
    } else {
      headerTitle.textContent = "Text Assistant";
      headerTitle.style.display = "inline";
      headerTitle.style.width = "";
      headerTitle.style.height = "";
      headerTitle.style.overflow = "";
    }
  }
  function setKeyStatus(el, text, color) {
    if (!el) return;
    el.textContent = text;
    el.style.color = color;
  }
  function updateApiBoxVisibility() {
    if (!apiKeyBox) return;
    const shouldShow = forceShowApiBox || !(openAiApiKey || claudeApiKey);
    apiKeyBox.style.display = shouldShow ? "block" : "none";
  }
  function syncKeyStatuses() {
    if (openAiStatus) {
      setKeyStatus(openAiStatus, openAiApiKey ? "OpenAI: Key loaded" : "OpenAI: Not set", openAiApiKey ? "#bbf7d0" : "#fecaca");
    }
    if (claudeStatus) {
      setKeyStatus(claudeStatus, claudeApiKey ? "Claude: Key loaded" : "Claude: Not set", claudeApiKey ? "#bbf7d0" : "#fecaca");
    }
  }

  // Settings button toggles API box
  if (settingsBtn) {
    settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      forceShowApiBox = !forceShowApiBox;
      updateApiBoxVisibility();
    });
  }

  // Load both keys from storage
  chrome.storage.local.get(["openaiApiKey", "claudeApiKey"], (result) => {
    openAiApiKey = result?.openaiApiKey || "";
    claudeApiKey = result?.claudeApiKey || "";
    syncKeyStatuses();
    refreshModelSelectOptions(modelSelect);
    updateApiBoxVisibility();
  });

  // Save OpenAI key
  if (openAiSaveBtn) {
    openAiSaveBtn.addEventListener("click", () => {
      const key = (openAiKeyInput?.value || "").trim();
      if (!key) {
        openAiApiKey = "";
        chrome.storage.local.remove("openaiApiKey", () => {
          setKeyStatus(openAiStatus, "OpenAI: Cleared", "#fecaca");
          refreshModelSelectOptions(modelSelect);
          updateApiBoxVisibility();
        });
        return;
      }
      openAiApiKey = key;
      chrome.storage.local.set({ openaiApiKey: key }, () => {
        setKeyStatus(openAiStatus, "OpenAI: Saved", "#bbf7d0");
        if (openAiKeyInput) openAiKeyInput.value = "";
        refreshModelSelectOptions(modelSelect);
        updateApiBoxVisibility();
      });
    });
  }

  // Save Claude key
  if (claudeSaveBtn) {
    claudeSaveBtn.addEventListener("click", () => {
      const key = (claudeKeyInput?.value || "").trim();
      if (!key) {
        claudeApiKey = "";
        chrome.storage.local.remove("claudeApiKey", () => {
          setKeyStatus(claudeStatus, "Claude: Cleared", "#fecaca");
          refreshModelSelectOptions(modelSelect);
          updateApiBoxVisibility();
        });
        return;
      }
      claudeApiKey = key;
      chrome.storage.local.set({ claudeApiKey: key }, () => {
        setKeyStatus(claudeStatus, "Claude: Saved", "#bbf7d0");
        if (claudeKeyInput) claudeKeyInput.value = "";
        refreshModelSelectOptions(modelSelect);
        updateApiBoxVisibility();
      });
    });
  }

  // Model selection
  if (modelSelect) {
    modelSelect.onchange = () => {
      currentModel = modelSelect.value;
      currentProvider = currentModel ? getProviderForModel(currentModel) : "";
      console.log("[CONTENT] Model changed to:", currentModel, "provider:", currentProvider);
    };
  }

  // Minimize / expand bubble (icon-only when minimized)
  function minimizePanel() {
    if (isMinimized) return;
    isMinimized = true;

    previousPanelStyles = {
      width: panel.style.width || "400px",
      height: panel.style.height,
      maxHeight: panel.style.maxHeight,
      borderRadius: panel.style.borderRadius,
      top: panel.style.top,
      right: panel.style.right,
      bottom: panel.style.bottom,
      left: panel.style.left,
      background: panel.style.background
    };

    body.style.display = "none";
    if (modelSelect) modelSelect.style.display = "none";
    applyHeaderTitleVisibility();
    if (headerRight) headerRight.style.display = "none";
    if (headerLeft) headerLeft.style.gap = "0";
    if (settingsBtn) settingsBtn.style.display = "none";

    if (minimizeBtn) {
      minimizeBtn.textContent = "";
      minimizeBtn.style.display = "none";
    }

    panel.style.width = "44px";
    panel.style.height = "44px";
    panel.style.maxHeight = "44px";
    panel.style.borderRadius = "9999px";
    panel.style.background = "transparent";
    panel.style.top = "";
    panel.style.left = "";
    panel.style.right = "20px";
    panel.style.bottom = "20px";

    headerBar.style.justifyContent = "center";
    headerBar.style.padding = "0";
    headerBar.style.background = "transparent";
    headerBar.style.cursor = "pointer";

    if (headerIcon) {
      headerIcon.src = bubbleIconSrc;
      headerIcon.style.display = "block";
      headerIcon.style.width = "44px";
      headerIcon.style.height = "44px";
      headerIcon.style.borderRadius = "50%";
      headerIcon.style.objectFit = "cover";
      headerIcon.style.background = "transparent";
      headerIcon.style.padding = "0";
      headerIcon.style.margin = "0";
      headerIcon.style.boxSizing = "border-box";
      headerIcon.style.border = "none";
      headerIcon.alt = "";
    }
  }

  function expandPanel() {
    if (!isMinimized) return;
    isMinimized = false;
    body.style.display = "flex";
    if (modelSelect) modelSelect.style.display = "inline-block";
    applyHeaderTitleVisibility();
    if (headerRight) headerRight.style.display = "flex";
    if (headerLeft) headerLeft.style.gap = "6px";
    if (settingsBtn) settingsBtn.style.display = "inline-flex";

    if (minimizeBtn) {
      minimizeBtn.textContent = "—";
      minimizeBtn.style.display = "inline-block";
    }

    if (previousPanelStyles) {
      panel.style.width = previousPanelStyles.width || "310px";
      panel.style.height = previousPanelStyles.height || "auto";
      panel.style.maxHeight = previousPanelStyles.maxHeight || "80vh";
      panel.style.borderRadius = previousPanelStyles.borderRadius || "10px";
      panel.style.top = previousPanelStyles.top || "80px";
      panel.style.right = previousPanelStyles.right || "20px";
      panel.style.bottom = previousPanelStyles.bottom || "";
      panel.style.left = previousPanelStyles.left || "";
      panel.style.background = previousPanelStyles.background || "white";
    } else {
      panel.style.width = "410px";  
      panel.style.height = "auto";
      panel.style.maxHeight = "80vh";
      panel.style.borderRadius = "10px";
      panel.style.top = "80px";
      panel.style.right = "20px";
      panel.style.bottom = "";
      panel.style.left = "";
      panel.style.background = "white";
    }

    headerBar.style.justifyContent = "space-between";
    headerBar.style.padding = "6px 10px";
    headerBar.style.background = PRIMARY_COLOR;
    headerBar.style.cursor = "default";

    if (headerIcon) {
      headerIcon.src = defaultIconSrc;
      headerIcon.style.width = "18px";
      headerIcon.style.height = "18px";
      headerIcon.style.borderRadius = "50%";
      headerIcon.style.objectFit = "cover";
      headerIcon.style.background = PRIMARY_COLOR;
      headerIcon.style.border = "none";
      headerIcon.alt = "Text Assistant";
    }
  }

  // Drag handlers
  function onDragMove(e) {
    if (!isDragging) return;
    panel.style.left = (e.clientX - dragOffsetX) + "px";
    panel.style.top = (e.clientY - dragOffsetY) + "px";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
    suppressClick = true;
  }

  function onDragEnd() {
    isDragging = false;
    document.removeEventListener("mousemove", onDragMove);
    document.removeEventListener("mouseup", onDragEnd);
    setTimeout(() => { suppressClick = false; }, 120);
  }

  headerBar.addEventListener("mousedown", (e) => {
    if (e.target?.id === "ai-model-select") return;
    if (e.target?.id === "ai-minimize-btn") return;
    if (e.target?.id === "ai-settings-btn") return;
    isDragging = true;
    const rect = panel.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    document.addEventListener("mousemove", onDragMove);
    document.addEventListener("mouseup", onDragEnd);
  });

  // Minimize button click
  if (minimizeBtn) {
    minimizeBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isMinimized) expandPanel();
      else minimizePanel();
    });
  }

  // Click bubble to expand
  headerBar.addEventListener("click", () => {
    if (isMinimized && !suppressClick) expandPanel();
  });

  // Action buttons (panel) – NOT auto-apply
  panel.querySelectorAll(".ai-action-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-mode");
      handleModeFromPanel(mode);
    });
  });

  // Custom run (panel)
  customRunBtn.onclick = () => {
    const prompt = customInput.value.trim();
    if (!prompt) {
      suggestionArea.value = "Enter a custom instruction above (e.g. 'make this more polite and shorter').";
      return;
    }
    handleModeFromPanel("custom_dialog_panel", prompt);
  };

  // Inline // run (panel)
  inlineRunBtn.onclick = () => {
    const rawBlock = customInput.value.trim();
    if (!rawBlock) {
      suggestionArea.value = "Paste text plus a // instruction into the box above, then click Run // inline text.";
      return;
    }
    const parsed = parseInlineCustomBlock(rawBlock);
    if (!parsed) {
      suggestionArea.value =
        "No valid // instruction line found in the custom text box.\n\nExample:\nLine 1\nLine 2\n// make this more polite and 30% shorter";
      return;
    }
    runTransform(parsed.textForModel, "custom_inline", parsed.instruction, { autoApply: false });
  };

  // Apply suggestion button
  applyBtn.onclick = () => {
    const suggestion = suggestionArea.value;
    applySuggestion(suggestion);
  };

  // Regenerate
  regenBtn.onclick = () => {
    if (!lastOriginalText || !lastMode) {
      suggestionArea.value = "Nothing to regenerate yet. Run a tool first.";
      return;
    }
    runTransform(lastOriginalText, lastMode, lastUserPrompt);
  };

  // Clear
  clearBtn.onclick = () => {
    originalArea.value = "";
    suggestionArea.value = "";
    lastOriginalText = "";
    lastMode = "";
    lastUserPrompt = null;
    setActionButtonActive(null);
  };

  // NEW: Tab switching
  const tabButtons = panel.querySelectorAll(".ai-tab-btn");
  const tabPanels = panel.querySelectorAll(".ai-tab-panel");

  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      const selectedTab = btn.getAttribute("data-tab");

      // Hide all panels
      tabPanels.forEach(p => {
        p.style.display = "none";
      });

      // Deactivate all buttons
      tabButtons.forEach(b => {
        b.style.background = "";
        b.style.color = "";
        b.style.borderBottom = "";
      });

      // Show selected panel
      const selectedPanel = panel.querySelector(`.ai-tab-panel[data-tab="${selectedTab}"]`);
      if (selectedPanel) {
        selectedPanel.style.display = "block";
      }

      // Highlight selected button
      btn.style.background = "#e0e7ff";
      btn.style.color = PRIMARY_COLOR;
      btn.style.borderBottom = `3px solid ${PRIMARY_COLOR}`;
    });
  });

  // Show first tab (quick fixes) by default
  if (tabButtons.length > 0) {
    tabButtons[0].click();
  }

  // expose controls for other scripts (e.g., context menu actions)
  window.aiPanelControls = {
    expandPanel: () => expandPanel(),
    minimizePanel: () => minimizePanel(),
    isMinimized: () => isMinimized,
    focusCustomInput: () => {
      expandPanel();
      // Switch to custom tab
      const customBtn = panel.querySelector('.ai-tab-btn[data-tab="custom"]');
      if (customBtn) customBtn.click();
      if (customInput) {
        customInput.focus();
        customInput.select();
      }
    }
  };

  // Start minimized so the assistant appears as a bubble by default
  minimizePanel();
}

function updatePanelText(original, suggestion) {
  const panel = createPanel();
  if (!panel) return; // Skip if no panel (inside iframe)
  
  const originalArea = panel.querySelector("#ai-original");
  const suggestionArea = panel.querySelector("#ai-suggestion");

  originalArea.value = original || "";
  suggestionArea.value = suggestion || "";
}

// ------------------ Mode helpers ------------------

// Panel interaction: show suggestion, do NOT auto-apply
function handleModeFromPanel(mode, optionalPrompt) {
  const panel = createPanel();
  const suggestionArea = panel.querySelector("#ai-suggestion");

  let { text, range } = getCurrentTextAndRange();
  if (!text || !text.trim() || !range) {
    suggestionArea.value = "Select some text in the page first, then click a button.";
    return;
  }

  lastRange = range;

  const standardModes = [
    "grammar", "rephrase", "paraphrase", "bullets",
    "expand", "shorten", "summarize",
    "formal", "neutral", "friendly", "scientific",
    "casual", "email"
  ];
  if (standardModes.includes(mode)) {
    setActionButtonActive(mode);
  } else {
    setActionButtonActive(null);
  }

  if (mode === "custom_dialog_panel") {
    const userPrompt = optionalPrompt ? optionalPrompt.trim() : "";
    if (!userPrompt) {
      suggestionArea.value = "Enter a custom instruction above (e.g. 'make this more polite and shorter').";
      return;
    }
    runTransform(text, "custom_dialog_panel", userPrompt, { autoApply: false });
    return;
  }

  if (mode === "custom_inline") {
    const parsed = parseInlineCustomBlock(text);
    if (!parsed) {
      suggestionArea.value =
        "No valid // instruction line found.\n\n" +
        "Select a block like:\n\n" +
        "Line 1\nLine 2\n// make this more polite and 30% shorter";
      return;
    }
    runTransform(parsed.textForModel, "custom_inline", parsed.instruction, { autoApply: false });
    return;
  }

  if (!standardModes.includes(mode)) {
    suggestionArea.value = `Unknown mode: ${mode}`;
    return;
  }

  runTransform(text, mode, null, { autoApply: false });
}

// Context-menu interaction: AUTO-APPLY result to page
async function handleModeFromContext(mode, optionalPrompt) {
  const panel = createPanel();
  const suggestionArea = panel.querySelector("#ai-suggestion");

  let { text, range } = getCurrentTextAndRange();
  if (!text || !text.trim() || !range) {
    suggestionArea.value = "Select some text first, then use the context menu.";
    return;
  }

  lastRange = range;

  const standardModes = [
    "grammar", "rephrase", "paraphrase", "bullets",
    "expand", "shorten", "summarize",
    "formal", "neutral", "friendly", "scientific",
    "casual", "email"
  ];

  if (mode === "custom_dialog_panel") {
    const userPrompt = optionalPrompt ? optionalPrompt.trim() : "";
    if (!userPrompt) {
      suggestionArea.value = "Custom instruction is empty.";
      return;
    }
    const shouldAutoApply = isMinimized;
    await runTransform(text, "custom_dialog_panel", userPrompt, { autoApply: shouldAutoApply });
    return;
  }

  if (mode === "custom_inline") {
    const parsed = parseInlineCustomBlock(text);
    if (!parsed) {
      suggestionArea.value =
        "No valid // instruction line found for inline custom.\n\n" +
        "Example:\nLine 1\nLine 2\n// make this more polite and 30% shorter";
      return;
    }
    const shouldAutoApply = isMinimized;
    await runTransform(parsed.textForModel, "custom_inline", parsed.instruction, { autoApply: shouldAutoApply });
    return;
  }

  if (!standardModes.includes(mode)) {
    suggestionArea.value = `Unknown mode from context menu: ${mode}`;
    return;
  }

  // If minimized → auto-apply; if expanded → show in panel
  const shouldAutoApply = isMinimized;
  await runTransform(text, mode, null, { autoApply: shouldAutoApply });
}

// ------------------ Message handling (context menu) ------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type !== "AI_TOOL") return;

  const mode = msg.mode;
  console.log("[CONTENT] AI_TOOL message received:", mode);

  // Run async without blocking sendResponse
  (async () => {
    if (mode === "custom_dialog") {
      const { text, range } = getCurrentTextAndRange();
      if (text && range) {
        lastRange = range;
        updatePanelText(text, "");
      }
      const panel = createPanel();
      if (window.aiPanelControls && typeof window.aiPanelControls.focusCustomInput === "function") {
        window.aiPanelControls.focusCustomInput();
      }
      const suggestionArea = panel.querySelector("#ai-suggestion");
      if (suggestionArea) {
        suggestionArea.value = "Type a custom instruction above, then click Run custom.";
      }
      return;
    }

    if (mode === "custom_inline") {
      await handleModeFromContext("custom_inline");
      return;
    }

    await handleModeFromContext(mode);
  })();
});

// ------------------ Init ------------------

if (window.self === window.top) {
  const panel = createPanel();
  setupPanelHandlers();
} else {
  console.log("[CONTENT] Running in iframe mode - no panel UI");
}
