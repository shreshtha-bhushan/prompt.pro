# Chrome Web Store submission

Text and answers for the developer dashboard, version 1.1.1, first release. Checked against the store's public pages on 1 January 2027. Labels in the dashboard may differ a little: it can only be read when signed in.

## Before you submit, in this order

1. **Email.** `support@promptpro.one` must receive mail. On 1 January 2027 the domain had no mail (MX) record. Set up a mailbox or forwarding, then send yourself a test from another address.
2. **Website.** The privacy policy that matches this version must be live at https://app.promptpro.one/privacy before the review starts. It says that Autocomplete is off until it is turned on.
3. **Developer account.** Register at https://chrome.google.com/webstore/devconsole, pay the one-time fee and turn on 2-Step Verification. The account's email address can't be changed later. Verify the contact address. Paid plans also need a postal address, and the dashboard may ask whether you are a trader: selling subscriptions normally makes you one.
4. **Test account.** Make one for the reviewer, with a password and no second step. Sign in with it in an Incognito window first: if a code is sent by email, the reviewer can't get in. Put its details in the dashboard only, never in this repository.
5. **Hand test** of `build/extension` in your own Chrome: first visit, sign in, one upgrade on each of the four sites, Autocomplete on and off, Save to PromptPro on a news page.

**Upload:** `build/promptpro-extension-1.1.1.zip`. To make it again, run `node scripts/pack-extension.js` and zip the content of `build/extension`, with `manifest.json` at the top.

## Store listing

**Name:** PromptPro

**Summary** (from the manifest): Upgrade prompts in ChatGPT, Claude, Gemini and Grok. AI features send your text to PromptPro's servers.

**Category:** Tools (Productivity). **Language:** English. **Mature content:** No.

**Description:**

```
PromptPro keeps your project notes, rules and best prompts beside ChatGPT, Claude, Gemini and Grok, so you don't have to explain your work again in every chat.

It opens in Chrome's side panel and stays there while you work.

KEEP YOUR CONTEXT
• Save notes for each project and add the ones you need to a message.
• Find the notes that fit the message you are writing.
• Select text in a chat or on a website and save it as a note.

UPGRADE A MESSAGE
• Turn a rough message into a clearer prompt.
• Compare it with your own words, then replace, insert or copy it. Undo brings your text back.

CONTINUE IN ANOTHER AI
• Take your notes, rules and the last reply from one chat to a new one. You check the text and send it yourself.

CHECK A REPLY
• Write rules, such as "No more than 80 words", and see which ones a reply broke. The check runs on your device.

REUSE YOUR PROMPTS
• Keep prompts with blanks to fill in, and look back at earlier upgrades.

WHAT LEAVES YOUR DEVICE
• An AI upgrade sends your message and the notes you switched on to PromptPro's servers and on to an AI provider.
• Autocomplete is off until you turn it on. It sends your draft while you type, and the free AI models it uses may keep that text and train on it.
• When you are signed in, your history, prompts and notes sync to your account.
• Usage analytics never contain your text. You can switch them off on the first screens or in your profile.
• Nothing you write is sent before you agree in the side panel.

GOOD TO KNOW
• AI upgrades need a free account. Without one, PromptPro makes a basic rewrite on your device.
• Paid plans with more credits are available.
• Needs Chrome 116 or newer.

Help: support@promptpro.one

PromptPro is not affiliated with or endorsed by OpenAI, Anthropic, Google or xAI.
```

**Website:** https://promptpro.one
**Support:** support@promptpro.one

**Pictures:**

| Field | File |
|---|---|
| Store icon, 128x128 | `assets/brand/chrome-store-icon-128.png` |
| Screenshots, 1280x800, in this order | `assets/store/screenshot-1-context.png` to `screenshot-5-library.png` |
| Small promo tile, 440x280 | `assets/brand/chrome-store-promo-440x280.png` |
| Marquee, 1400x560 | `assets/brand/chrome-store-marquee-1400x560.png` |

`node scripts/make-store-pictures.js` makes the screenshots again from the built panel. Their content is invented.

## Privacy

**Single purpose:**

> PromptPro helps people write and reuse prompts on AI chat websites. It keeps their notes, rules and prompts in a side panel, adds them to the message box, and improves the message they are writing.

**Why each permission is needed:**

| Permission | Answer |
|---|---|
| `storage` | Keeps the user's settings, sign-in session, projects, notes, saved prompts and history on their device. |
| `sidePanel` | The whole interface of PromptPro is a side panel that stays open beside the AI chat. |
| `contextMenus` | Adds one item, "Save to PromptPro", to the right-click menu of selected text. |
| `activeTab` | When the user presses "Save to PromptPro" on a page, it gives the title and address of that page, which are shown in the save form. Nothing else of the page is read. |
| `cookies` | Reads only the sign-in cookie (`__session`) of app.promptpro.one, so that a user who is signed in on our website is signed in here too. No other site's cookies are read. |
| Host access: chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, grok.com | Shows the Upgrade button beside the message box, reads and writes the message box, and reads the last reply on the page only when the user presses "Check the last reply" or "Continue in another AI". |
| Host access: app.promptpro.one | Our own website: sign-in, AI upgrades and sync of the user's saved items. |

**Remote code:** No, I am not using remote code. Every script is in the package. The server returns only text and data.

**Data that is collected:** tick these.

| Type | Why |
|---|---|
| Personally identifiable information | Name and email address of the account |
| Authentication information | The sign-in session |
| Personal communications | The messages that the user upgrades in a chat |
| Location | Only because an IP address counts as location, and our server logs hold it |
| User activity | Usage analytics, such as "an upgrade was run", without any text |
| Website content | Text that the user selects and saves, with the page's title and address |

Leave these empty: health information, financial and payment information (payments are on our website, through Whop), and web history (only pages that the user saves from are kept, never a list of visits).

**The three statements:** data is not sold or given to third parties outside the approved uses; it is not used for anything unrelated to the single purpose; it is not used for credit or lending. All three match the privacy policy. Read them yourself before you tick them: they are your legal statement.

**Privacy policy:** https://app.promptpro.one/privacy

## Instructions for the reviewer

```
1. Click the PromptPro icon. The side panel opens.
2. Choose "Sign in" and use the test account above. Go back to the panel, press "Next", then "Agree and continue".
   Before this step the extension sends nothing that the user writes.
3. Open https://chatgpt.com (or Claude, Gemini or Grok) and type: write about coffee
4. Press "Upgrade" in the side panel. Compare the result and press "Replace message".
5. In the panel, open "Context", add a note, and press "Add" to put it in the message.
6. On any website, select text, right-click and choose "Save to PromptPro".
Autocomplete is off by default. Turn it on under your profile picture, Preferences.
```

## What could still hold up the review

- Access to several chat sites and the cookies permission usually mean a longer, manual review.
- **Autocomplete uses free AI models that may train on the text.** It is now off by default and says so, but the store limits how user data may be passed on. A model whose provider doesn't keep or train on the text removes the question.
