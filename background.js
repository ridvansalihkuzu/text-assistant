// background.js - MV3 service worker

const OPENAI_CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_DEFAULT_MODEL = "gpt-5-mini";

const CLAUDE_MESSAGES_URL = "https://api.anthropic.com/v1/messages";
// Update Claude default to Haiku 4.5 and reflect new lineup in comments
const CLAUDE_DEFAULT_MODEL = "claude-haiku-4-5-20251001"; // other options: claude-sonnet-4-5-20250929, claude-opus-4-1
const CLAUDE_API_VERSION = "2023-06-01";

const PROVIDERS = {
  OPENAI: "openai",
  CLAUDE: "claude"
};

function normalizeMode(mode) {
  return (mode || "grammar").trim();
}

function buildInstruction(mode) {
  const normalized = normalizeMode(mode);
  switch (normalized) {
    case "grammar":
      return "Fix grammar, spelling, and punctuation of the given text. Keep the original meaning and tone, and change the wording as little as possible. Return ONLY the corrected text without explanations or quotation marks.";
    case "paraphrase":
      return "Rewrite the text to improve clarity and flow. Keep the same meaning, but you may change wording and sentence structure. Return ONLY the rewritten text without explanations or quotation marks.";
    case "rephrase":
      return "Rephrase the text lightly to improve readability while keeping the same structure. Prefer minimal edits and avoid changing the meaning. Return ONLY the rephrased text without explanations or quotation marks.";
    case "shorten":
      return "Rewrite the text to be significantly shorter and more concise, while keeping the key information and core message. Remove redundancy and filler. Return ONLY the shorter text without explanations or quotation marks.";
    case "expand":
      return "Expand the text by adding clarifying detail and smooth transitions. Keep the original meaning but elaborate where helpful. Return ONLY the expanded text without explanations or quotation marks.";
    case "summarize":
      return "Summarize the text into a concise overview capturing only the essential points. Avoid adding new information. Return ONLY the summary without explanations or quotation marks.";
    case "formal":
      return "Rewrite the text in a more formal, professional tone suitable for an email. Keep the same meaning and keep it polite and clear. Do not add new content. Return ONLY the rewritten text without explanations or quotation marks.";
    case "neutral":
      return "Rewrite the text in a neutral, objective tone. Remove emotional language while preserving the meaning. Return ONLY the rewritten text without explanations or quotation marks.";
    case "casual":
      return "Rewrite the text in a more casual, friendly tone, as if writing to a colleague or friend. Keep the same meaning. Return ONLY the rewritten text without explanations or quotation marks.";
    case "friendly":
      return "Rewrite the text in a warm, friendly tone that still sounds professional. Keep the same meaning. Return ONLY the rewritten text without explanations or quotation marks.";
    case "scientific":
      return "Rewrite the text in a precise, scientific tone using formal academic language. Keep the meaning accurate and avoid emotional language. Return ONLY the rewritten text without explanations or quotation marks.";
    case "bullets":
      return "Convert the text into a concise bullet list. Each bullet should express one clear idea. Remove redundancy and keep it easy to skim. Start each bullet point with '- '. Return ONLY the bullet list, without extra commentary.";
    case "email":
      return "Turn the text into a polite, professional email. Add a natural greeting and a suitable closing line. Keep the original intent and key information. Do not invent new facts. Return ONLY the email body including greeting and closing, without explanations or quotation marks.";
    case "custom":
      return "You are a text transformation assistant. The user will provide an instruction and a piece of text. Apply the instruction as faithfully as possible to the provided text only. Do not add new facts that are not implied by the text or the instruction. Return ONLY the transformed text, without explanations or quotation marks.";
    default:
      return "Fix grammar, spelling, and punctuation of the given text. Return ONLY the corrected text without explanations or quotation marks.";
  }
}

function temperatureForMode(mode) {
  const normalized = normalizeMode(mode);
  const conservativeModes = new Set([
    "grammar",
    "formal",
    "email",
    "shorten",
    "summarize",
    "scientific",
    "neutral"
  ]);
  return conservativeModes.has(normalized) ? 0.2 : 0.5;
}

function inferProviderFromModel(modelId = "") {
  if (!modelId) return PROVIDERS.OPENAI;
  if (/^claude/i.test(modelId)) {
    return PROVIDERS.CLAUDE;
  }
  return PROVIDERS.OPENAI;
}

function normalizeProvider(provider, modelId = "") {
  const normalized = (provider || "").toLowerCase();
  if (normalized === PROVIDERS.OPENAI || normalized === PROVIDERS.CLAUDE) {
    return normalized;
  }
  return inferProviderFromModel(modelId);
}

function buildMessages({ text, mode, userPrompt }) {
  const instruction = buildInstruction(mode);
  const normalized = normalizeMode(mode);
  
  let userContent = `${instruction}\n\nText to transform:\n${text}`;
  
  if (normalized === "custom" && userPrompt) {
    userContent = `${instruction}\n\nUser Instruction:\n${userPrompt}\n\nText:\n${text}`;
  }

  return [
    {
      role: "user",
      content: userContent
    }
  ];
}

function buildClaudeUserContent({ text, mode, userPrompt }) {
  const normalized = normalizeMode(mode);
  if (normalized === "custom" && userPrompt) {
    return `Instruction:\n${userPrompt}\n\nText:\n${text}`;
  }
  return text;
}

async function callOpenAI({ text, mode, userPrompt, model, apiKey }) {
  if (!apiKey) {
    throw new Error("Missing API key. Paste your OpenAI key in the panel.");
  }
  if (!text) {
    throw new Error("No text provided.");
  }

  const effectiveModel = (model || OPENAI_DEFAULT_MODEL).trim() || OPENAI_DEFAULT_MODEL;
  const messages = buildMessages({ text, mode, userPrompt });
  const payload = {
    model: effectiveModel,
    messages: messages
  };

  // Only add temperature for models that support it
  // GPT-5 models (gpt-5, gpt-5-mini, gpt-5-nano) do NOT support custom temperature
  const modelsWithoutTempSupport = [
    "gpt-5",
    "gpt-5-mini",
    "gpt-5-nano",
    "gpt-4o",
    "gpt-4-turbo",
    "gpt-4-vision"
  ];
  const supportsTemp = !modelsWithoutTempSupport.some(m => effectiveModel.startsWith(m));
  
  if (supportsTemp) {
    payload.temperature = temperatureForMode(mode);
  }

  const resp = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(payload)
  });

  if (!resp.ok) {
    let details = "";
    try {
      const errJson = await resp.json();
      details = errJson?.error?.message || JSON.stringify(errJson);
    } catch (_err) {
      details = resp.statusText;
    }
    throw new Error(`OpenAI error (${resp.status}): ${details}`);
  }

  const data = await resp.json();
  const output = data?.choices?.[0]?.message?.content?.trim();
  if (!output) {
    throw new Error("No content returned from OpenAI.");
  }
  return output;
}

async function callClaude({ text, mode, userPrompt, model, apiKey }) {
  if (!apiKey) {
    throw new Error("Missing API key. Paste your Claude key in the panel.");
  }
  if (!text) {
    throw new Error("No text provided.");
  }

  const effectiveModel = (model || CLAUDE_DEFAULT_MODEL).trim() || CLAUDE_DEFAULT_MODEL;
  const payload = {
    model: effectiveModel,
    max_tokens: 2000,
    temperature: temperatureForMode(mode),
    system: buildInstruction(mode),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: buildClaudeUserContent({ text, mode, userPrompt })
          }
        ]
      }
    ]
  };

  const resp = await fetch(CLAUDE_MESSAGES_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": CLAUDE_API_VERSION,
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify(payload)
  });

  if (!resp.ok) {
    let details = "";
    try {
      const errJson = await resp.json();
      details = errJson?.error?.message || JSON.stringify(errJson);
    } catch (_err) {
      details = resp.statusText;
    }
    throw new Error(`Claude error (${resp.status}): ${details}`);
  }

  const data = await resp.json();
  const output = data?.content?.[0]?.text?.trim();
  if (!output) {
    throw new Error("No content returned from Claude.");
  }
  return output;
}

async function handleTransformRequest(payload = {}) {
  const text = (payload.text || "").trim();
  const mode = normalizeMode(payload.mode);
  const userPrompt = (payload.user_prompt || "").trim();
  const model = (payload.model || "").trim();
  const provider = normalizeProvider(payload.provider, model);
  const apiKey = (payload.api_key || "").trim();

  const request = { text, mode, userPrompt, model, apiKey };
  const output =
    provider === PROVIDERS.CLAUDE
      ? await callClaude(request)
      : await callOpenAI(request);

  return output;
}

chrome.runtime.onInstalled.addListener(() => {
  console.log("[BG] onInstalled - creating context menu");

  chrome.contextMenus.create({
    id: "ai-tools",
    title: "Text Assistant",
    contexts: ["selection"]
  });

  const items = [
    { id: "custom_dialog", title: "Custom prompt…" },
    { id: "custom_inline", title: "Use // inline block (auto apply)" },
    { separator: true },
    { id: "grammar", title: "Proofread for mistakes and grammar" },
    { id: "rephrase", title: "Rephrase this" },
    { id: "paraphrase", title: "Paraphrase this" },
    { id: "bullets", title: "Bulletize this" },
    { id: "expand", title: "Expand this" },
    { id: "shorten", title: "Shorten this" },
    { id: "summarize", title: "Summarize this" },
    { id: "email", title: "Emailify this" },
    { separator: true },
    { id: "formal", title: "Re-write this formally" },
    { id: "neutral", title: "Re-write this neutrally" },
    { id: "friendly", title: "Re-write this friendly" },
    { id: "scientific", title: "Re-write this scientifically" },
    { id: "casual", title: "Re-write this casually" }
  ];

  items.forEach((item, index) => {
    if (item.separator) {
      chrome.contextMenus.create({
        id: `separator-${index}`,
        parentId: "ai-tools",
        type: "separator",
        contexts: ["selection"]
      });
      return;
    }
    chrome.contextMenus.create({
      id: item.id,
      parentId: "ai-tools",
      title: item.title,
      contexts: ["selection"]
    });
  });
});

// When user clicks a menu item, tell the content script which mode to run
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !info.menuItemId) return;

  const validIds = [
    "grammar",
    "rephrase",
    "paraphrase",
    "bullets",
    "expand",
    "shorten",
    "summarize",
    "formal",
    "neutral",
    "friendly",
    "scientific",
    "casual",
    "email",
    "custom_dialog",
    "custom_inline"
  ];
  if (!validIds.includes(info.menuItemId)) return;

  console.log("[BG] Menu clicked:", info.menuItemId, "Selection:", info.selectionText, "frameId:", info.frameId);

  // IMPORTANT: send message to the frame where the selection actually is
  chrome.tabs.sendMessage(
    tab.id,
    {
      type: "AI_TOOL",
      mode: info.menuItemId
    },
    { frameId: info.frameId }
  );
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== "AI_RUN_TRANSFORM") return;

  handleTransformRequest(msg.payload)
    .then(output => {
      sendResponse({ success: true, output });
    })
    .catch(err => {
      console.error("[BG] Transform error:", err);
      sendResponse({ success: false, error: err.message || "Unknown error" });
    });

  return true; // keep the message channel open for async response
});
