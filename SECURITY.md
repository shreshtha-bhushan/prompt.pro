# PromptPro — Security, Privacy, and Chrome Web Store Alignment

This document summarizes the threat model for a Chrome extension that injects UI next to third-party AI chat surfaces, and records how PromptPro mitigates those risks.

## Threat model (summary)

| Threat | Description | Mitigation |
|--------|-------------|------------|
| **T1 — UI injection abuse** | Malicious or buggy DOM injection could block Send, steal clicks, or spoof native controls. | Inject a **sibling** before the send control (`insertBefore`), `type="button"`, `stopPropagation` on our UI only, `data-promptpro` markers, no overlay on native buttons. |
| **T2 — Keylogging / input capture** | Reading every keystroke or full page text and exfiltrating it. | No keystroke logging. Prompt text is read when the user invokes upgrade/apply and, while the user has turned autocomplete on (it is off by default), as they type in a supported composer. |
| **T3 — Unauthorized exfiltration** | Sending prompts or browsing data to third-party servers. | Prompt content is sent only to the PromptPro API, which forwards it to model providers through OpenRouter. Local heuristics are the fallback. |
| **T4 — Storage disclosure** | Stolen device or malicious extension reading storage. | Settings and data are kept in extension storage; signed-in users' history, library and context notes are also synced to Supabase. Users can clear history and library in the side panel. |
| **T5 — Message spoofing** | Another page sending `chrome.runtime.sendMessage` to the extension. | Message handlers validate **`sender.id === chrome.runtime.id`** so only this extension’s contexts (side panel, content, service worker) are accepted. |
| **T6 — Clipboard abuse** | Writing sensitive data without user action. | Clipboard use in the side panel is **button-triggered** (“Copy”) only. |

Residual risk: **any** content script can be affected by page scripts in the same world; we do not claim immunity from a fully compromised renderer. The design minimizes attack surface and avoids privileged patterns (e.g. no `<all_urls>`).

## Secure injection guidelines

1. **Anchor, not replace** — Never remove or replace the host send button; insert beside it in the same flex row when possible.
2. **Explicit button types** — Use `type="button"` so injected controls do not submit host forms.
3. **Event boundaries** — Use `stopPropagation()` on our controls to avoid triggering host handlers; avoid capturing listeners that wrap the entire composer unless necessary.
4. **Minimal z-index** — Use high stacking only where needed (popover, dropdown) so host tooltips remain usable; avoid full-screen transparent layers.
5. **No shadowing of critical ARIA** — Do not duplicate `aria-label` of the send control; keep our control as a separate named control.

## Privacy architecture

- **Data locations**: `chrome.storage.local` for settings, history, library, and context blocks; optional `chrome.storage.session` for ephemeral session state.
- **Data flow**: Content script → `chrome.runtime.sendMessage` → service worker → local scoring, then the PromptPro API (`/api/upgrade`, `/api/autocomplete`) for AI features. Signed-in data syncs through `/api/extension/sync`.
- **Transparency**: Description and UI copy must state that AI features send prompt text to servers, including while typing when autocomplete is on.
- **Consent**: Until the user presses **Agree and continue** under "What leaves your device", the service worker sends no prompt, draft, note, history or analytics (`hasAgreed()`). `scripts/test-consent.js` checks it.
- **User control**: History can be cleared; library entries and context blocks can be deleted in the side panel or the dashboard.

## Chrome Web Store policy alignment (high level)

- **Single purpose**: Improve prompts on supported AI sites; no unrelated behavior.
- **Narrow permissions**: `storage`, `activeTab`, `cookies` (PromptPro's own sign-in), `sidePanel`, `contextMenus`, and host permissions for the listed chat sites and app.promptpro.one only. No `tabs` and no `<all_urls>`. The packed extension has no `localhost`.
- **No undisclosed collection**: Remote transmission of prompts must be disclosed in the listing and privacy policy.
- **Privacy policy**: Publish a short policy that matches the above (what is sent, what is stored, how to delete).

Review the [Chrome Web Store Developer Program Policies](https://developer.chrome.com/docs/webstore/program-policies) before publication; this file is engineering guidance, not legal advice.
