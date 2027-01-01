<div align="center">

<img src="./assets/readme/hero.png" alt="PromptPro Hero Banner" width="100%" />

# PromptPro ✦ Upgrade your prompts. Everywhere.
The first native prompt optimization layer that lives inside AI tools—right where you type.

[![Website](https://img.shields.io/badge/Website-PromptPro-8B5CF6?style=flat-square&logo=vercel&logoColor=white)](https://promptpro.one)
[![Get for Chrome](https://img.shields.io/badge/Chrome-Extension-4285F4?style=flat-square&logo=google-chrome&logoColor=white)](https://promptpro.one)
[![Privacy Policy](https://img.shields.io/badge/Privacy-Policy-34D399?style=flat-square&logo=privacyguides&logoColor=white)](https://app.promptpro.one/privacy)

[**Visit Landing Page →**](https://promptpro.one) | [**Get for Chrome →**](https://promptpro.one)

</div>

---

### **No context switching. Just better prompts.**

PromptPro is a lightweight Chrome Extension that upgrades your prompts in real-time, directly inside the input boxes of **ChatGPT**, **Claude**, **Gemini**, and **Grok**. Say goodbye to copying and pasting from external prompt optimizers.

## 💎 Features at a Glance

<div align="center">
  <img src="./assets/readme/features.png" alt="PromptPro Features" width="900px" style="border-radius:12px; border:1px solid rgba(255,255,255,0.1)"/>
</div>

*   **Inline UX Integration**: Injects a sleek "✨ Upgrade" button directly beside the native send button in your favorite AI chat platforms.
*   **Apple-Inspired Aesthetics**: Experience state-of-the-art glassmorphic UI, fluid momentum animations, and a calm monotone side panel that stays open beside your chat.
*   **Intelligent Strategies**: Leverage contextually smart strategies like **Enhance** 🚀, **Elaborate** 📝, and **Concise** ⚡ to structure prompts mathematically, optimizing for the best AI inference results.
*   **Tone Crafting**: From Professional to Academic, use the liquid-glass tone selector to refine the exact "flavor" of the AI's response.
*   **What leaves your device**: AI upgrades send your prompt to PromptPro's servers and on to model providers through OpenRouter. Autocomplete is off until you turn it on. It sends draft text as you type. Settings are stored in `chrome.storage.local`; if you sign in, history, library and context notes are also synced to your account. See the [privacy policy](https://app.promptpro.one/privacy).

---

## 📐 See it in action 

<div align="center">
  <img src="./assets/readme/demo.png" alt="See it in action" width="900px" style="border-radius:12px; border:1px solid rgba(255,255,255,0.1)"/>
</div>

PromptPro uses a monolithic, zero-friction DOM interception strategy to anchor securely onto React/Angular frameworks without corrupting them. The injected UI feels like a native part of the web app, but operates strictly inside the isolated extension boundary.

---

## 🎨 The Side Panel

Click the PromptPro icon in your toolbar. The panel opens beside the chat and stays open while you work:
*   **Home:** See your message, add the notes of a project, choose a strategy, an AI mode and a tone, and upgrade. You read the new version before it replaces yours, and you can undo it.
*   **History:** Your upgrades, to open, copy or put back into a chat.
*   **Library:** Prompts you saved, with blanks to fill in.
*   **Context:** Notes about your clients and projects, kept apart by project. A project can also have rules, such as “No more than 60 words”. Press **Check the last reply** to see which ones a reply breaks. The check runs on your device, without AI.
*   **Continue in another AI:** In a project's “⋯” menu. Takes the next step, the rules, the notes that are on and the last reply to a new chat in ChatGPT, Claude, Gemini or Grok. You choose what goes along, and you send it.
*   **Find notes:** In a project with 8 notes or more, press **Find notes for this message** to see which ones share words with it. It works on your device, without AI, and you choose which to turn on.
*   **Save from any website:** Select text, right-click and choose **Save to PromptPro**. The panel shows it before anything is saved. When such a note is on, the AI gets it as a quote, with the name of the site.

---

## 🛠 Installation

<div align="center">
  <img src="./assets/readme/install.png" alt="Install PromptPro" width="800px" style="border-radius:12px; border:1px solid rgba(255,255,255,0.1)"/>
</div>

**Prerequisites:** Google Chrome, Brave, Arc, or Microsoft Edge.

### Option 1: Direct Link (Recommended)
Visit the [**PromptPro Install Page**](https://promptpro.one) to get the latest version for Chrome.

### Option 2: Developer Mode (Local Setup)
1. **Clone or Download:** Pull this repository to your local machine.
2. **Open Extensions Page:** Open your browser and navigate to `chrome://extensions/`.
3. **Toggle Developer Mode:** Turn on the "Developer mode" switch in the top right.
4. **Build the extension:** Run `npm install` in the `panel/` folder once, then `node scripts/pack-extension.js` in the root folder. Do the second again after each change. The built folder leaves out `localhost`: to work against a server on your computer, load the root folder instead.
5. **Load Unpacked:** Click "Load unpacked" and select the `build/extension` folder.
6. **Pin PromptPro:** 📌 Pin the sparkle icon to your toolbar for immediate access to your history and preferences!

**Working on the code?** See [docs/development.md](docs/development.md).

---

## 🕹 How to Use

1.   Navigate to [ChatGPT](https://chatgpt.com), [Claude](https://claude.ai), [Gemini](https://gemini.google.com), or [Grok](https://grok.com).
2.   Type a crude, simple prompt directly into the standard input box (e.g., *"write me a python loop"*).
3.   Instead of hitting Enter, click the glowing **✨ Upgrade** button right next to the Send button.
4.   A sleek glassmorphic popover instantly displays the optimized, multidimensional rewritten prompt.
5.   Hit **Apply (✓)**. Your input text is instantly substituted in the DOM.
6.   Send it to the AI for a vastly superior answer!

---

<br/>
<div align="center">
  <picture><source media="(prefers-color-scheme: light)" srcset="./assets/brand/wordmark-on-light.png" /><img src="./assets/brand/wordmark-on-dark.png" alt="PromptPro" width="300px" /></picture>
  <p>Built with 🤍 for maximum productivity.</p>
  <p><a href="https://promptpro.one">promptpro.one</a> · <a href="mailto:support@promptpro.one">support@promptpro.one</a></p>
</div>

