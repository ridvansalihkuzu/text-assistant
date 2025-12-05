# Text Assistant – AI Writing Helper Browser Extension

Transform your writing on **any website** with AI-powered suggestions. Right-click to fix grammar, adjust tone, summarize, or apply custom instructions instantly.

---

## 📋 Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [How to Use](#how-to-use)
- [Models & Providers](#models--providers)
- [Project Structure](#project-structure)
- [Technical Details](#technical-details)
- [Privacy & Security](#privacy--security)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## ✨ Features

### 🖱️ Right-Click Context Menu (Auto-Apply)

Select text anywhere on the web → right-click → **Text Assistant** → choose an action. The AI rewrites your text and **automatically replaces it**.

**Available actions:**

| Category | Options |
|----------|---------|
| **Quick Fixes** | Proofread • Rephrase • Paraphrase • Bulletize • Expand • Shorten • Summarize |
| **Tone & Format** | Formal • Neutral • Friendly • Scientific • Casual • Emailify |
| **Custom** | Custom prompt… • Use `//` inline block |

### 📌 Floating Side Panel

A draggable bubble in the bottom-right corner that expands into a full control panel.

**Three tabs:**

1. **Quick Fixes** – One-click buttons for common transformations
2. **Tone & Format** – Adjust the voice and style of your text
3. **Custom** – Paste text + custom instruction, or use inline `//` syntax

**Preview & edit:**

- See the original selected text (read-only)
- View the AI suggestion (editable)
- Apply, regenerate, or clear

### 🤖 Flexible Model Selection

Switch between **OpenAI** and **Claude** models:

**OpenAI:**
- GPT-5 (intelligent reasoning)
- GPT-5 mini (fast & efficient) – *default*
- GPT-5 nano (fastest & cheapest)

**Claude (Anthropic):**
- Claude Haiku 4.5 (fast)
- Claude Sonnet 4.5 (balanced)
- Claude Opus 4.1 (creative)

### 🔒 Local Storage & Privacy

- Your **API keys are stored locally** in your browser (never uploaded to third-party servers)
- Only sent directly to OpenAI or Anthropic HTTPS endpoints
- Extension does **not** log or track your text

---

## 📦 Installation

### Chrome (Local Development)

1. Clone or download this repository
2. Open `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **"Load unpacked"**
5. Select the `chrome/` folder (the one with `manifest.json`)
6. Text Assistant now appears in your extensions

**To use:**
- Click the puzzle icon → pin **Text Assistant**
- Open any website, select text, right-click to see the context menu
- Or click the bubble icon to expand the side panel

### Firefox (Temporary Add-on)

1. Clone or download this repository
2. Open `about:debugging#/runtime/this-firefox`
3. Click **"Load Temporary Add-on…"**
4. Select `firefox/manifest.json`
5. Text Assistant appears in the toolbar

---

## 🚀 Quick Start

### 1. Set Your API Key

**First time only:**

1. Select any text on a page (e.g., in Gmail or a blog)
2. Click the **Text Assistant bubble** in the bottom-right (or icon in toolbar)
3. The panel opens → click the **⚙ settings icon** in the header
4. The blue **API keys** box appears
5. Paste your OpenAI or Claude API key
6. Click **Save key** → the box hides (key is now stored locally)

**Getting keys:**
- **OpenAI:** [platform.openai.com/api-keys](https://platform.openai.com/api-keys)
- **Claude:** [console.anthropic.com](https://console.anthropic.com)

![API Key Setup](demo-images/api-key-setup.png)

### 2. Transform Text

**Method A: Right-click (auto-apply)**

```
Select text → right-click → Text Assistant → Proofread
↓
Your text is instantly replaced on the page
```

**Method B: Side panel (preview & edit)**

```
Select text → click bubble → choose tool → Review suggestion → Click Apply
↓
You can edit the suggestion before replacing
```

### 3. Choose Your Model

Click the **model dropdown** in the panel header to switch between GPT-5 mini, Claude, etc.

---

## 📖 How to Use

### Right-Click Context Menu

**When it appears:**
- Whenever you right-click on **selected text** (minimum 1 character)

**What happens:**
1. The AI processes your text using the selected model
2. Your text is **automatically replaced** on the page
3. The side panel opens to show the result

**Example:**

You select: `"I am ritin to provid a rongly speled e-mail exampl, as you askd."`

Right-click → **Text Assistant** → **Proofread**

Result: `"I am writing to provide a wrongly spelled e-mail example, as you asked."` (spelling fixed)

![Context Menu Demo](demo-images/context-menu.png)

---

### Side Panel (Full Control)

#### Opening the Panel

- Click the **bubble icon** (bottom-right of any page), or
- Use the context menu (panel opens automatically)


#### Tab: Quick Fixes

One-click buttons for common tasks:

- **Proofread** – Fix grammar, spelling, punctuation (minimal changes)
- **Rephrase** – Lightly improve readability, keep same structure
- **Paraphrase** – Rewrite more freely while preserving meaning
- **Bulletize** – Convert paragraph into bullet points
- **Expand** – Add detail and smooth transitions
- **Shorten** – Make it more concise
- **Summarize** – Create a brief overview

![Quick Fixes Tab](demo-images/quick-fixes.png)

#### Tab: Tone & Format

Adjust the voice and style:

- **Formal** – Professional, email-ready tone
- **Neutral** – Objective, emotionless
- **Friendly** – Warm but still professional
- **Scientific** – Precise, academic language
- **Casual** – Conversational, relaxed
- **Emailify** – Turn text into a complete email (with greeting + closing)

![Tone & Format Tab](demo-images/tone-format.png)


#### Tab: Custom

**Two ways to use custom instructions:**

**Option 1: Free-form instruction**

```
1. Type any instruction in the text area
   Example: "Make this funny and add emojis"
2. Click [Run custom prompt]
3. AI applies your instruction
4. Review & click [Apply]
```

**Option 2: Inline instruction (// syntax)**

Paste text with an instruction on a `//` line:

```
I think you should go to the store
// Make this more polite and 30% shorter
```

Then click **[Run // inline text]** → AI extracts the instruction and text → applies it.

![Custom Prompting Demo](demo-images/custom-prompt.png)

---

### Action Buttons

| Button | What it does |
|--------|------------|
| **Apply** | Replace the selection on the page with the suggestion |
| **Regenerate** | Ask the AI again using the same text & mode (get a different result) |
| **Clear** | Erase both text areas |

---

### Minimize / Expand Bubble

- Click **[−]** in the header to minimize the panel into a small bubble
- Click the **bubble icon** to expand it again
- Drag the bubble by its header to move it around


---

## 🤖 Models & Providers

### Switching Providers

Click the **model dropdown** in the top-right of the panel header:

**OpenAI models:**
- **GPT-5** – Intelligent reasoning, best quality
- **GPT-5 mini** – Fast & efficient (recommended default)
- **GPT-5 nano** – Fastest, cheapest, good for simple tasks

**Claude models:**
- **Claude Haiku 4.5** – Fast, good for quick tasks
- **Claude Sonnet 4.5** – Balanced speed & quality
- **Claude Opus 4.1** – Most capable, best for complex writing

### How Model Selection Works

1. **Available models** depend on which API keys you've saved
2. If you have an **OpenAI key**, you see OpenAI models
3. If you have a **Claude key**, you see Claude models
4. If you have **both**, you can switch between them anytime

### API Key Management

**View saved keys:**
1. Click the **⚙ settings icon** (header)
2. The blue **API keys** box appears
3. You see the status of each key ("Key loaded" or "Not set")

**Update a key:**
1. Open the API keys box
2. Paste a new key in the field
3. Click **Save key**

**Remove a key:**
1. Open the API keys box
2. Leave the field empty
3. Click **Save key** → it clears



---

## 🔧 Technical Details

### How It Works (High Level)

```
User selects text
    ↓
Right-click or click panel
    ↓
content.js sends text + mode to background.js
    ↓
background.js builds a prompt & calls OpenAI/Claude API
    ↓
API returns transformed text
    ↓
content.js displays it in panel &/or replaces selection on page
```

### Message Flow

1. **User action** (context menu or panel button) → `content.js` captures selected text
2. **content.js** sends message to `background.js` with: `{ text, mode, model, api_key }`
3. **background.js** calls the appropriate API (OpenAI or Claude)
4. **API response** is sent back to `content.js`
5. **content.js** shows result in panel and/or replaces text on page

### Text Replacement Strategy

The extension handles multiple text contexts:

- **Textareas & inputs** – Replace `.value` property
- **Rich editors (e.g., Gmail)** – Use `document.execCommand()` for undo support
- **Plain text on page** – Replace the DOM node (with basic formatting preserved)

Layout preservation:
- Bullet points (`-`, `*`, `•`) are detected and kept as `<ul><li>` lists
- Paragraphs are wrapped in `<p>` tags
- Basic structure is maintained when inserting text

---

## 🔒 Privacy & Security

### Your Data

✅ **What is sent to OpenAI/Claude:**
- Only the text you select + your instruction
- Nothing else (no browsing history, no page structure, no cookies)

❌ **What is NOT sent anywhere:**
- Your API keys (stored only in local browser storage)
- Your browsing history
- Any personal information beyond the text you choose

### API Keys

- Stored in `chrome.storage.local` / `browser.storage.local` (local to your browser profile)
- Never uploaded to Text Assistant servers (there are no servers)
- Only sent to official OpenAI or Anthropic HTTPS endpoints
- You can view/delete them anytime via the settings box

### Permissions

The extension requests:

- `contextMenus` – To show the right-click menu
- `activeTab` – To know which tab you're on
- `storage` – To save your API keys locally
- `https://api.openai.com/*` – To call OpenAI's API
- `https://api.anthropic.com/*` – To call Claude's API

---

## 📜 License

This project is licensed under the **Apache License 2.0**.

You may use, modify, and distribute this code under the terms of the license.

See the full license text in the [LICENSE](LICENSE) file.

---

## 🤝 Contributing

Found a bug? Have a feature idea? 

Feel free to open an issue or submit a pull request!

---

