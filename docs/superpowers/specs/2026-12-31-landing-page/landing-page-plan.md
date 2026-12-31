# Landing page plan: promptpro.one

31 December 2026. **Status: built on 1 January 2027** in the `PromptProLanding` repository, pull request 2. The design was approved as a [prototype](prototype/index.html), and the site follows it.

The build has `/`, `/your-data`, a 404 page, sitemap, robots, a share picture and structured data. `/privacy` and `/terms` go to the app, where the final texts live in `web/content/legal/`. The search pages in section 7 are not built yet.

Source of the live page: the `PromptProLanding` repository. Product facts were checked in the code that is now on `main`, including the new dashboard (merged 31 December, pull request 48).

## 1. The decision in short

| | Today | New |
|---|---|---|
| What we sell | A prompt improver | Notes and rules you save once and use in four AI chats. Prompt upgrades support this |
| Who it is for | Anyone who uses AI | Anyone who keeps giving AI the same background. **Each section shows a different person and task** |
| Headline | Write better prompts. Instantly. | **Say it once.** |
| Main action | "Get", which opens a sign-up page | The same **Get ⊕** button, kept as you decided. It opens sign-up now, and the Chrome Web Store once the listing is live |
| Search | One page for everything | A home page that converts, plus a few pages that each answer one search |

Context still comes first, as you approved on 26 December. On 31 December you asked for a general page instead of one for freelancers and clients, with different use cases explaining the features. Client work is now one example among seven.

## 2. Fix on the live page now

These are wrong or broken today, so they should not wait for the new page.

| # | Live today | Problem | Change to |
|---|---|---|---|
| 1 | "The AI Engine turns on only when you opt in" and "no data sent anywhere" | Autocomplete is **on by default** and sends drafts while people type. Its free AI models may keep that text and train on it | "AI upgrades and Autocomplete send your text to our servers and AI providers. You can turn Autocomplete off." |
| 2 | "Designed to improve prompts without harvesting or selling your prompt data" | Leaves out what free AI models may do with drafts | "We don't sell your prompts." Then link to the privacy policy |
| 3 | Perplexity, named throughout | The extension doesn't run there | Grok |
| 4 | "+38 Avg Lift", "247 prompts upgraded", scores such as 42 → 94 | Sample numbers that read as results. Only one is labelled as an example | Remove. Bring numbers back when they are measured |
| 5 | Max plan | Renamed | Ultra |
| 6 | Privacy Policy and Terms links | They go nowhere (`#privacy`, `#terms`) | `app.promptpro.one/privacy` and `/terms` |
| 7 | X, GitHub, Discord and LinkedIn links | They go nowhere | Remove until the profiles exist |
| 8 | Newsletter "Subscribe" | The button does nothing, so the address is lost | **Remove the whole newsletter box** (decided 31 December) |
| 9 | "Add the PromptPro extension to your browser" | There is no public listing to add it from | "Create your account" until there is |
| 10 | Personal Memory, Batch optimization, multi-pass, prompt versioning | I found these only in plan lists, not in the product code | Remove unless you can show me where they work |

## 3. What changes, section by section

The old page is 12,826 px tall on a computer and 16,895 px on a phone, about 21 phone screens. The new one has 14 sections and a footer, most of them one line, one paragraph and one picture. The held scenes add scrolling: the prototype is about 31,300 px on a computer and 22,800 px on a phone, so it is **longer** than the old page. If that feels long, Find and Uses are the first to cut.

| Order | Old section | Decision | New section | Its one job |
|---|---|---|---|---|
| 1 | Navigation: Features, How it works, Pricing, "Get" | Change | Features, Uses, Pricing, Questions, **Get ⊕** | Reach the main action |
| 2 | Hero: "Write better prompts. Instantly." | Replace | Hero with a real panel screenshot | Say what it is, for whom, in 5 seconds |
| 3 | Logo strip with Perplexity | Change | One line under the hero: ChatGPT, Claude, Gemini, Grok | Answer "does it work with mine?" |
| 4 | "Your prompt. Upgraded." demo | Move down | The problem: the same background, explained again | Show we know the situation |
| 5 | Prompt anatomy (role, task, context) | Remove | How it works, 3 steps. *Example: applying for jobs* | Make it feel simple |
| 6 | "Stop retyping the same context" | Expand; this is the best old idea | Separate projects, and you choose what is sent. *Example: two design clients* | Main reason to choose us |
| 7 | Not on the page | **Add** | Four features, each with its own section and example: *building an app, a team update, a thesis, a small shop* | Show the new features and who they help |
| 8 | Upgrade modes and before/after | Shrink to one block | Upgrade a rough message. *Example: planning a trip* | Keep the prompt audience |
| 9 | Fake dashboard | Replace | The real dashboard's layout, rebuilt in code, with a marked example account | Show the full page |
| 10 | "Private by design" | Move out | Its own page, linked in the footer (your decision, 31 December) | Facts for people who look for them |
| 11 | Pricing | Correct | Three plans, from the real limits | Help people choose |
| 12 | Not on the page | **Add** | Questions and answers | Handle doubts, answer searches |
| 13 | "Upgrade the way you prompt" | Rewrite | Final call to action | Repeat the one action |
| 14 | Footer with newsletter box | Shrink | Product links, Privacy, Terms and copyright. **No newsletter** | Help people find the policies |

## 4. New copy

### Voice, taken from Apple's Pro pages

Read on 31 December: [MacBook Pro with PROLED XDR](https://www.apple.com/in/macbook-pro/proled-xdr-display/), [iPad Pro](https://www.apple.com/in/ipad-pro/) and [MacBook Pro](https://www.apple.com/in/macbook-pro/). We borrow the method, never the lines.

| What Apple does | How we use it |
|---|---|
| Names the feature in small type, then says one short line in very large type ("Touch" / "Magic on tap.") | Every feature gets its name, then one line of 3 to 7 words |
| The line has a second meaning that comes from the feature itself | "Right click. Right project." only works for a tool that saves by right click |
| One paragraph below carries the plain facts | The headline has the character; the paragraph has the proof |
| Starts a sentence in white and continues in grey ("Next-level productivity. Open more windows…") | Picture captions: the first words in white, the rest in grey |
| Big numbers stand alone ("2,000 nits") with a footnote | Only our tested example has numbers. We don't invent others |
| The H1 is the plain product name; the famous line is separate text | Search gets the product and the four AI names; people get "Say it once." |

**Where we differ.** Apple writes "the world's best". We have no proof for words like that, so we use exact examples and say openly what the product doesn't do.

### Hero

| Part | Old | First draft | Now |
|---|---|---|---|
| H1, small | Works with ChatGPT, Claude, Gemini & Perplexity | Chrome extension for ChatGPT, Claude, Gemini and Grok | **PromptPro for ChatGPT, Claude, Gemini and Grok** |
| Display line | Write better prompts. Instantly. | Stop repeating yourself to AI. | **Say it once.** |
| Text | Turn rough ideas into clear, effective prompts… | Save your notes and rules once. PromptPro adds the ones you choose… | **PromptPro keeps your notes and rules beside the chat, and adds the ones you pick to your message.** |
| Button | Get ⊕ | Get ⊕ | **Get ⊕**, unchanged. Screen readers hear "Get PromptPro" |
| Under it, before the listing | Nothing | Chrome extension in private beta. Free plan with 50 AI credits a month. | **In private beta for Chrome. Free plan included.** |
| Under it, after the listing | Nothing | Free plan with 50 AI credits a month. Works in Chrome on a computer. | **For Chrome on your computer. Free plan included.** |
| Second link | See how it works | Watch the demo | **Watch it in 30 seconds** |

**Other display lines**

| Line | Why it is second choice |
|---|---|
| Your AI forgets. Your notes don't. | Sharp, but some AI chats do have memory now, so it can be argued with |
| Every chat, already briefed. | Good rhythm, but "every" is untrue: four sites, and you choose the notes |
| Stop repeating yourself to AI. | Clear, and still our plain description of the problem. Reads like an advert for any memory tool |

### Body: one feature, one line, one person

| Section | Small name | Display line (H2) | Paragraph | Example shown |
|---|---|---|---|---|
| Problem | None | **You've explained this before. Just not to this chat.** | Your writing style is in a ChatGPT project. Last week's decision is in Claude. The details are in a document somewhere. So you type it all again. | None; the reader fills in their own |
| How it works | Notes | **A head start for every new chat.** | Write down what someone new would need to know. Pick the notes for this message, read what will be added, and send it yourself. | **Applying for jobs.** My experience, roles I want, how I write. Message: "Write a cover letter for this advert" |
| Separate projects | Projects | **Playful for the bakery. Formal for the law firm.** | Each project uses only its own notes. Change the project and the notes change with it. You can edit the text before it goes in. | **A designer with two clients** |
| Continue | Continue in another AI | **Start in ChatGPT. Finish in Claude.** | Your next step, your rules, your notes and the last reply go into a new chat. Read it, change it, then press send. Files and the rest of the chat stay behind. | **Building an app.** Plan the login page in one, write the code in the other |
| Check | Check the reply | **Sixty words means sixty words.** | Write your rules in plain words. One press shows which ones the reply broke, and marks the exact words. Whether it sounds friendly is still your call. | **A team lead's weekly update.** "3 of 4 rules broken" |
| Save | Save from any website | **Right click. Right project.** | Select a line on a web page and send it to the project you want. The note remembers which site it came from. | **A student's thesis.** A finding from a journal page |
| Find | Find notes | **You wrote it down. Here it is.** | Ask about a late delivery and PromptPro finds your refund policy and delivery times. It compares words on your device, without AI. Small print: "Starts at 8 notes in a project. Free holds 5." | **A small shop.** Nine notes, two found |
| Upgrade | Upgrade | **Go ahead, type it badly.** | "plan 4 days in lisbon" is enough to start. PromptPro writes a clearer version and shows both. Use the new one, or keep yours. | **Planning a trip.** Score 21 to 89. The rewrite is my example; replace it with a recorded result before launch |
| Dashboard | Dashboard | **Room to spread out.** | Your projects, saved prompts and history on a full page, when the side panel feels small. | An example account: Harvey Specter, with clients from the TV series Suits |
| Privacy (own page) | Privacy | **Read this before you paste anything.** | Some of your text leaves your computer. Here is what, when, and who gets it. | The table below |
| Pricing | None | **Free to start. $10 a month if it sticks.** | The side panel works the same on every plan. You pay for more AI credits, room for more notes and the stronger AI modes. | None |
| Questions | None | **Fair questions.** | The answers below | None |
| Final | None | **Say it once. Start here.** | Three notes are enough for your first project. Free holds five. | None |

**Tested through the product's own code on 31 December**

| Feature | What goes in | What the product says |
|---|---|---|
| Check | Rules: No more than 60 words. No emojis. Never say "leverage". Sound friendly. The reply is an AI-written team update | "3 of 4 rules broken": 70 words, one emoji, one "leverage". Sound friendly: "You check this one" |
| Find | Nine shop notes and the message "Reply to a customer whose delivery is late and who wants a refund" | Refund policy, then Delivery times. The other seven are left out |
| Upgrade | "plan 4 days in lisbon", and the example rewrite on the page | Scores 21 and 89. The scoring is real; the rewrite was written by me, not by the product |

**How to show the examples**

| Rule | Why |
|---|---|
| Name the example in the picture caption, such as "Applying for jobs." in white | People scan for themselves |
| One example per section, with no tabs or carousel to click through | Hidden examples don't get read, on phones above all |
| Use real recordings of the real panel, with invented content marked as an example | The old page lost trust with invented results |
| No names, faces or quotes of invented people as customers | They would look like testimonials. The one exception is the Suits account in the dashboard, which its caption names as an example. **Those names belong to a TV series: get the rights checked or replace them before the page goes live** |

### Privacy table, now on its own page

| When you | What happens |
|---|---|
| Add notes, find notes or check a reply | It runs on your device. No AI is used |
| Send a message to ChatGPT, Claude, Gemini or Grok | That company receives everything in the message, including added notes |
| Press Upgrade with AI | Your text goes to our servers and an AI provider |
| Leave Autocomplete on (it starts on) | Your draft is sent as you type. The free AI models it uses may keep it and train on it. Turn it off in Profile |
| Sign in | Notes, prompts and history sync to your account |

**My advice:** make Autocomplete start off before launch. People will bring private and work text, and "on by default, may be used for training" is the hardest line on this page to defend.

### Pricing

| | Free | Plus | Ultra |
|---|---|---|---|
| Old line | Try PromptPro free | For people who use AI every day | When quality matters more than quantity (called Max) |
| **New line** | Five notes and a fair try. | For the chats you're in every day. | For long days and the strongest mode. |
| Price | $0 | $10 a month or $100 a year | $25 a month or $250 a year |
| AI credits a month | 50 | 500 | 2,000 |
| Notes | 5 | 50 | Unlimited |
| Saved prompts | 25 | 250 | Unlimited |
| AI modes | Quick | Quick, Advanced | Quick, Advanced, Max |
| Button | Start free | Choose Plus | Choose Ultra |

**Yearly shows a "2 months free" tag.** $100 is ten months of $10, and $250 is ten months of $25. These are the prices already set in Whop, so nothing has to change there.

Under the plans: "Quick uses 1 credit, Advanced 5 and Max 10. Adding notes, checking rules and finding notes use none. Full refund within 7 days of your first payment if you've used no more than 50 credits since paying."

Left out on purpose: days of history. The plan list says 30 and 90 days, but the clean-up keeps 180 for both. Decide which is right first.

### Questions and answers

| Question (H3) | Answer |
|---|---|
| What is PromptPro? | PromptPro is a Chrome extension that keeps your notes and rules in projects and adds the ones you choose to your messages in ChatGPT, Claude, Gemini and Grok. It also rewrites rough messages and checks replies against your rules. |
| Who is it for? | Anyone who keeps giving AI the same background: people applying for jobs, students, developers, teams, small shops and freelancers. If you use one AI for one-off questions, you probably don't need it. |
| How is it different from ChatGPT Projects? | A ChatGPT project works inside ChatGPT. A PromptPro project works in ChatGPT, Claude, Gemini and Grok. If you only use ChatGPT, its own projects may be all you need. |
| Can I move a ChatGPT chat to Claude? | You can take the task across: your next step, your rules, the notes you chose and the last reply. The full conversation and its files stay in ChatGPT. |
| Does it remember things automatically? | No. You choose what to save and what to add to each message. |
| Can notes from one project end up in another? | A project uses only its own notes, and you see them before sending. Check that the right project is selected. |
| Does PromptPro read my chats? | Checking a reply or continuing in another AI reads the last reply on your device when you press the button. Autocomplete sends your draft while you type, unless you turn it off. |
| Do I need an account? | You can start without one. You need a free account for separate projects and rules, and to sync your work. |
| Does it work on a phone? | No. It needs Chrome 116 or newer on a computer. |

Checked in the current code: without an account, the panel asks people to sign in before they can make a project. My first draft missed that. Recheck every answer on release day.

## 5. Copy rules, and where they come from

| Rule | Source | How this plan uses it |
|---|---|---|
| One reader, one action | Copyblogger | The reader who is tired of repeating themselves; one button, repeated. Examples vary, the promise doesn't |
| The first screen says who it is for and what they get | Copyblogger | The small H1 names the four AI chats; the text names what happens |
| Benefit before feature; ask "so what?" | Copyblogger, Jasper | "Move a task from ChatGPT to Claude", not "cross-model handover" |
| Clear beats clever | Copyblogger | A display line may play with words only if the small name above it and the paragraph below it are plain |
| Every claim needs proof | Copyblogger | Invented numbers go; real screenshots come in |
| More "you" than "we" | Copyblogger | Checked before release |
| Use the customer's own words | Both | Replace my wording with phrases from your first five interviews |
| Answer doubts openly | Both | Questions section, privacy page in the footer, refund terms beside the prices |
| A specific button | Both | You chose to keep "Get ⊕", so the line under it says what people get |
| A competitor must not be able to use the same line | Copyblogger, marketing skills | "Better prompts, better results" fails, so it goes |

**Missing proof.** We have no testimonials, no user numbers and no measured results. Until testers give us quotes, use the recording, real screenshots and your name as the maker. I won't write placeholders that look real.

## 6. Search: technical fixes

| # | Today | Why it matters | Change to | Priority |
|---|---|---|---|---|
| 1 | The same page is also live at `promptpro-beta.vercel.app`, and GitHub links there | Two copies compete, and links go to the wrong one | Permanent redirect to `promptpro.one`; update the links in the GitHub README | High |
| 2 | No canonical address | Nothing tells Google which copy is the main one | `https://promptpro.one/` on the home page, its own address on every other page | High |
| 3 | No sharing picture | Links in WhatsApp, LinkedIn and X look empty | 1200 × 630 picture with the headline and the panel | High |
| 4 | One page in the sitemap | We can appear for one topic at most | Add each page in section 7, with real change dates | High |
| 5 | Missing pages repeat the home page title | Confusing in browser tabs and tools | "Page not found" with links to the main pages | Low |
| 6 | Old `/about` and `/demo` on the app site, listed in its sitemap | Outdated text can still be found and quoted | Redirect both to the new site and take them out of the sitemap | High |
| 7 | React error #418 on load: server and browser text differ | The page is partly drawn again. The likely cause is today's date in the fake dashboard | Goes away with that section; confirm in the console | Medium |
| 8 | 556 KB of JavaScript, including Clerk, though sign-in lives in the app | Slower on phones | Remove Clerk; load the shader after the text. Goal: under 200 KB | High |
| 9 | Icon exists only as SVG | Some places need PNG | Add 48, 192 and Apple icon sizes | Low |
| 10 | Text at 10 to 12 px in more than 80 places | Hard to read, worst on phones | At least 14 px, body text 16 px or more | Medium |
| 11 | Search Console and Bing: I can't see whether they are set up | Without them we can't measure anything | Verify both and submit the sitemap | High |

Already good: the text is in the server's HTML, `www` redirects correctly, the page answered in 0.2 seconds, and Google, ChatGPT, Claude and Perplexity crawlers can all read it.

### Title and description

| | Old | New |
|---|---|---|
| Title | PromptPro — Write Better Prompts. Get Better AI Results. | Reusable Context for ChatGPT, Claude & Gemini \| PromptPro (57 characters) |
| Description | PromptPro adds structure, context, and clarity to your prompts… | Say it once. PromptPro keeps your notes and rules beside ChatGPT, Claude, Gemini and Grok, and adds the ones you pick to your message. Free plan included. (154) |
| Keywords tag | 10 phrases | Remove. Google ignores it |
| Structured data | `SoftwareApplication` with a category Google doesn't list | `Organization`, `WebSite` and `SoftwareApplication` with `BusinessApplication`, all plans and Chrome. No star rating until real reviews are shown on the page |

## 7. Search: pages to build

I had no keyword tool, so there are **no search volumes here**. "Seen" means Google suggests the phrase while typing, which shows that people search for it but not how many.

| Order | Page | Search it answers | Seen? | What makes it worth reading |
|---|---|---|---|---|
| 1 | `/` | promptpro, ai context extension | Yes | The product |
| 2 | `/move-chatgpt-chat-to-claude` | move chatgpt chat to claude, switch from chatgpt to claude | **Yes, many versions** | The free manual way first, then ours, and what can't be moved |
| 3 | `/prompt-optimizer` | ai prompt optimizer chrome extension, prompt enhancer extension | **Yes, many versions** | Real before and after examples. Keeps the audience of the old page. Crowded |
| 4 | `/chatgpt-not-following-instructions` | chatgpt not following project instructions, chatgpt ignores instructions | **Yes, many versions** | Fixes to try, then how to check a reply |
| 5 | `/does-chatgpt-remember-across-chats` | chatgpt memory across chats, between projects | **Yes, many versions** | What ChatGPT carries over and what it doesn't, tested by us. Then how to keep notes you control |
| 6 | `/chatgpt-and-claude-together` | how to use chatgpt and claude together | **Yes, many versions** | Three tasks done across both, with screenshots |
| 7 | `/pricing` | promptpro pricing | Not checked | Limits, credits and refunds in one place |
| 8 | `/security` | is promptpro safe | Not checked | Every permission and why. Testers check this first |
| Later | One page per use case, such as students or freelancers | Not checked, except freelancers: no suggestions | Only where we have a real user's story. Near-identical pages do harm |
| Later | `/compare/ai-context-flow`, `/compare/memoryplugin` | their names plus "review" or "alternative" | Yes | Only after you have used both products. Include where they are better |

**Search supports your change.** "AI for freelancers with several clients" showed no suggestions, while general problems showed many: moving a chat, ignored instructions, memory across chats, a better prompt. So the home page sells, and pages 2 to 6 bring visitors to it.

**The cost of being general.** MemoryPlugin and the prompt tools speak to the same wide group, so the headline alone won't set us apart. The examples, the choice of what is sent and the reply check have to do that.

| Page | Title | Characters |
|---|---|---|
| Move a chat | How to Move a ChatGPT Chat to Claude and Keep Context | 53 |
| Prompt optimizer | AI Prompt Optimizer for ChatGPT, Claude & Gemini \| PromptPro | 60 |
| Instructions | ChatGPT Not Following Instructions? 6 Fixes to Try | 50 |
| Memory | Does ChatGPT Remember Across Chats? What Carries Over | 53 |
| Both together | How to Use ChatGPT and Claude Together (With Examples) | 54 |
| Pricing | PromptPro Pricing: Free, Plus and Ultra Plans | 45 |
| Security | PromptPro Permissions and Privacy, Explained | 44 |

## 8. AI search (ChatGPT, Claude, Perplexity, Google AI)

| What to do | Why | Priority |
|---|---|---|
| Say what PromptPro is in one plain sentence, the same on the site, the store and every profile | AI answers repeat what sources agree on | High |
| Start each section and answer with the answer | A short passage can be quoted without the rest of the page | High |
| Put plans, limits and supported sites in real tables | Easy to read and compare | High |
| Publish things only we know: our test of 38 real replies, our 30-message note search | Google asks for first-hand content that isn't available everywhere | High |
| Name you as the maker, with a real profile | Shows who stands behind the claims | Medium |
| Get listed where people compare tools: Chrome Web Store, Product Hunt, AlternativeTo | AI tools also quote other sites | High, after the store listing |
| Keep all crawlers allowed | `OAI-SearchBot` decides whether ChatGPT search can show us | Already done |
| Ask 10 fixed questions in 4 AI tools each month and note who is named | The only way to see progress | Medium |
| `llms.txt` | Google says it neither helps nor hurts. Cheap for other tools | Low |
| FAQ structured data | Google stopped showing FAQ results in May 2026. Keep the visible questions, skip the markup | Skip |
| Dozens of near-identical pages | Google can treat them as spam | Don't |

## 9. The name

| Finding | Detail |
|---|---|
| Another extension has our name | [PromptPro: AI Prompt Enhancer](https://chromewebstore.google.com/detail/gojfjcfbkphnpckmafopnlemelldbemo): 410 users, for ChatGPT, Claude and Gemini, last updated July 2025 |
| There may be a second | A directory lists the [same name under another ID](https://extscope.org/extension/nihmneffgldllfnlhkiienkjopibkoaf). I didn't open that page |
| We aren't found | A search for our name and headline returned them, not promptpro.one |

| Option | For | Against |
|---|---|---|
| **A. Keep PromptPro and add a description** (my pick for the beta): "PromptPro: Notes & Context for AI Chats" | No rebuild; separates us from the prompt tools | Name searches stay shared, and there may be a legal risk |
| B. Rename before the store upload | Own name in search; fits the new direction | New domain, logo, store texts and legal pages |

Have the name checked for trademarks before you spend on search. Changing it after pages and reviews exist costs much more.

## 10. Build order

| Step | Work | Needs from you |
|---|---|---|
| 1 | Section 2: correct the live page | Approval |
| 2 | Decide the name and Autocomplete's default | Two decisions. The button is settled |
| 3 | Real recordings of the seven examples and the 30-second demo | Your OK on the seven examples; no real people's data |
| 4 | Design the page from section 11. **Done as a prototype, all sections** | Approval of the design and the colour |
| 5 | Build it on a branch, checked on localhost | Your check before any push |
| 6 | Technical fixes from section 6 | Access to Search Console and Bing |
| 7 | Pages 2, 3 and 4 | Your reading of each |
| 8 | Other pages, then comparisons | Tester quotes; hands-on use of the competitors |

**Ready to publish when:** every claim matches the release; no link goes nowhere; the main button works on computers, and phones offer to send the link to a computer; no console errors; the page can be used at 320 px and with a keyboard; loading reaches 2.5 seconds or less for the main content on a phone.

**What to measure:** visitors who press the main button, installs, and people who add notes to a message on two separate days. The last one matters most.

## 11. Look, grid, type and scroll motion

Rules come from the `landing-page-design` skill you chose, measurements from Apple's pages at 1440 px, and the look from our own panel and dashboard. On 31 December you asked to bring back the live site's arc hero and heatmap footer and to use gradients.

### One colour in each section

You decided this on 31 December, after an all-green page and a page with many colours. The page stays black, grey and white, and blue is the only colour added. Check the reply is the one exception, with ember.

| Where | Colour | What it does |
|---|---|---|
| Hero | Blue | The light of the arc |
| Problem | Blue | Each word passes through blue before it turns white; "before." stays blue |
| Notes | Blue | The switches, the dots and the light under the panel |
| Projects | Blue | The edge that crosses the screen. Once the white law firm sheet is all in, blue light comes in from its right side |
| Continue, Save, Find | Blue | The dots and trails, the selected line, the two notes found |
| Check | **Ember** | The side glows as rules break, and "70 words" turns red |
| Upgrade | Blue | The score and the light behind it |
| Uses | Blue | The slow gradient (ShaderGradient) and the star |
| Dashboard | Blue | A wide, bright light behind the top edge, project icons, scores, the library chart and the activity days. The logo keeps the product's black and white shader |
| Pricing, final, footer | Blue | The Plus plan and the "2 months free" tag, the rays (Paper's god rays), the heatmap star, and the lower half of the letters "PRO". No blue light behind the footer |
| Get in the nav bar | Blue | The only blue button, `#0071e3` with white text. Every other Get stays white |
| Every section | Blue | One key word or phrase in most headlines. "Pro" in PromptPro is blue only in the nav bar and in the big name in the footer |

Blue is `#0a84ff`, with `#3395ff` for text on black and `#0066d6` for text on the white sheet. Green is no longer used. The colour switch in the corner is gone.

### Visual hierarchy: four levels in every section

| Level | What | Style | Colour |
|---|---|---|---|
| 1 | Display line | 60 px semibold | White |
| 2 | The product picture | 10 to 12 columns wide | The place with the most detail |
| 3 | Small feature name | 20 px semibold | White |
| 4 | Paragraph and caption | 20 px, then 16 px | Grey, with the first words of a caption in white |

One thing per screen. If two things compete, the smaller one moves down or goes. The white Get ⊕ button is the only solid white shape on the page.

### Type scale: Geist, one family

| Use | Computer | Phone | Apple, for comparison |
|---|---|---|---|
| Hero and final display line, bold | 72 to 144, a tenth of the width | 16% of the width, on one line | 80 / 84 on iPad Pro |
| Section display line | 60 / 60 | 36 / 40 | 64 / 68 on MacBook Pro |
| Numbers such as "70 words" | 48 / 48 | 36 / 40 | 48 / 58 |
| Small feature name, intro paragraph | 20 / 28 | 18 / 28 | 25 and 21 |
| Body and questions | 16 / 24 | 16 / 24 | 17 / 25 |
| Captions and small print | 14 / 20 | 14 / 20 | 14 / 20 |

Semibold for headings, regular for text. Only the hero and final lines are bold. Letters in display sizes sit 3% closer. I measured every display line in Geist: each fits on one or two lines at 60 px, and at 36 px on a phone the longer ones wrap to two or three. Geist is already the font of the panel; the landing page loads it from Google without the semibold weight, so it must ship its own file.

### 12-column grid

| | Computer (1440) | Tablet (768) | Phone (390) |
|---|---|---|---|
| Columns | 12 | 8 | 4 |
| Gap | 24 | 24 | 16 |
| Widest content | 1224 | Full, 40 margin | Full, 24 margin |
| Space between sections | 192 (96 + 96) | 128 (64 + 64) | 128 (64 + 64) |

Every section runs from edge to edge (your decision, 31 December). The columns below say where the text and the main subject stand.

| Section | Columns on a computer | Layout |
|---|---|---|
| Hero | Text 2 to 11, centred. Picture 1 to 12 | Arc behind, panel and chat in front |
| Problem | 2 to 11 | Only large type, no picture |
| Notes | Text 1 to 5, picture 6 to 12 | Side by side |
| Continue | Text 3 to 10, picture 1 to 12 | Full width, the biggest moment |
| Check | Picture 1 to 7, text and numbers 8 to 12 | Mirrored from Notes |
| Uses | Example 1 to 5, list of six uses 7 to 12 | The list in large type; our star as a wire drawing |
| Projects | Whole screen | One project gives way to the other, from edge to edge |
| Save | Text 1 to 5, picture 6 to 12 | Side by side |
| Find | Text centred, picture edge to edge | Nine notes stand on one shelf |
| Upgrade, Dashboard | Text centred, picture edge to edge | Full width |
| Footer | 1 to 5 and 6 to 12 | Heatmap star; links and the last Get ⊕ where the newsletter was; the name in giant letters |
| Privacy (own page) | 1 to 12 | A real table; one block per row on phones |
| Questions | Heading 1 to 5, answers 6 to 12 | The heading stays while the answers scroll |
| Final | Text centred | Rays of light rise behind it |
| Pricing | Three plans of 4 columns | Plus in the middle |

Text blocks never pass 680 px. On phones everything becomes one column: name, line, paragraph, picture.

### Scroll-linked motion

Motion has one job here: to show what the product does. Where it explains nothing, nothing moves. Built with GSAP and the choreograph and apple-design skills. Every row marked "built" can be scrolled in the [prototype](prototype/index.html); open it through a local server, because a plain file preview does not run its scripts.

| Section | Leads | Moves with it | On phones |
|---|---|---|---|
| **Opening** (built) | The star turns in, then the name swooshes out of it to the right | A blue trail and a sideways blur fade as the name slows. Both zoom out and fade while the hero settles. 1.7 seconds, then about 1 second to clear | Same |
| **Hero** (holds for 2.9 extra screens; built) | The arc rises and the product comes up from behind it. The panel slides in and the chat makes room | A film of about 18 seconds with a cursor, on a loop. It types a rough line, adds three notes, changes the strategy from Concise to Enhance, slides the AI mode from Quick to Max and presses Upgrade. The button's light flies into the chat box and becomes the new message in 0.4 seconds. The camera moves in for each step. Then the message is sent, everything eases back to its start and the film plays again, for as long as it is on the screen. The first time round it speeds up if the scroll is ahead, so the finished message is always seen. A Pause button sits under it, because movement that never stops needs one | The same film, framed for a phone. It holds for one extra screen |
| **Problem** (holds for one extra screen; built) | Words go from grey through blue to white, in reading order | The sentence lies back like a road and stands up as it is read | Same |
| **Continue** (holds for one extra screen; built) | The next step, rules, note and last reply travel to Claude. Each gap is shorter than the one before | The light travels with them. A card's surface fades as it lands. The file and the older chat stay behind and dim | No hold. Plays once in 3.2 seconds, last card first |
| **Check** (holds for one extra screen; built) | Words light up as they are counted, 0 to 70 | Each rule changes at the word that breaks it: "leverage", then word 61, then the emoji. "Sound friendly" stays yours | No hold. Plays once in 4.5 seconds |
| **Uses** (holds for 2.3 extra screens; built) | Scrolling walks through the six uses; pointing at one shows it at once | The star turns, the light moves, the example changes. The chosen name is sharp and the others blur with distance | No hold, with the plain glow |
| **Upgrade** (holds for 1.6 extra screens; built) | The rough message types itself | The score goes from 21 to 89 and the clearer version appears line by line. The buttons go to either version | No hold. Plays once |
| **Dashboard** (holds for 1.7 extra screens; built) | The screen lies back and comes flat as you scroll, while the blue light behind it widens | It fills with the scroll: projects, numbers counting up, charts, days. On a low screen it then moves up to show its last rows | Shows the dashboard's own phone layout: no sidebar, four numbers in two columns, a tab bar at the bottom. It holds while its page scrolls inside the frame |
| **Save** (holds for 1.6 extra screens; built) | The line gets selected | The menu opens, "Save to PromptPro" is chosen, the note lands in Thesis | No hold. Plays once |
| **Find** (holds for 1.6 extra screens; built) | "delivery" lights up and its thread runs to the note | Then "refund" does the same | No hold. Plays once |
| Footer (built) | The letters of the name rise | The heatmap moves slowly | Same |
| Notes (built) | Three steps scroll past while the panel stays | The panel follows: notes written, three turned on, text in the message | The steps play once by themselves |
| **Projects** (holds for 2.2 extra screens; built) | The bright edge crosses the whole screen | The bakery gives way to the law firm, then the blue light comes in from the right. The page moves on only after that. Buttons go to either side | Same |
| Pricing, Questions (built) | Nothing on scroll, except the light on Plus | Prices change when you press Yearly; answers open in 0.35 seconds | Same |
| Every headline (built) | Lines rise from behind an edge, once | Nothing | Same |
| Final (built) | The rays rise from below | The two lines come up after them | Same |

| Rule | Value |
|---|---|
| What may move | Position, scale and opacity. Marks and rule states may also change colour |
| One lead per scene | Everything else starts from an event in the lead, never from a delay of its own |
| Movement that isn't linked to scroll | Under 1.3 seconds and once. The gradient, the rays, the dashboard logo and the heatmap are the only things that keep moving, slowly, and only while on screen |
| Scrolling | Lenis smooths the mouse wheel (your choice, 31 December). Touch, keyboard and the reduced motion setting keep the browser's own. The page never jumps to a section by itself |
| Scrolling back up | Linked scenes run backwards exactly |
| Held sections | Ten: hero, Problem, Projects, Continue, Check, Save, Find, Upgrade, Uses, Dashboard. From 1000 by 560 px; below 720 px high most held screens are drawn a little smaller, so nothing is cut off. Problem, Projects and Dashboard also hold on phones |
| Parallax | Light and pictures behind move less than the page, objects in front move more, and words stay with the page. A held screen sinks and darkens while the next one slides over it. Half the distance on phones |
| Opening | Plays on a fresh visit or a reload. Not when coming back, not from another page of the site, not for a link into a section. Any scroll, tap or key ends it. The page loads behind it |
| Hero film | It shows the real side panel: its controls, words and credit costs. It is shortened: the real panel shows a result to accept first, and the caption says it is a shortened example. With reduced motion only the last picture is shown |
| Width | Every section and the footer run from edge to edge. The name in the footer grows with the screen |
| Light | Light stays behind the dashboard and inside its own card. It never lies over the content |
| Corners | Squircle where the browser can draw it (Chrome and Edge). Others show normal round corners |
| Motion that never stops | **Built:** a "Pause motion" button in the footer. Accessibility rules ask for one when motion lasts over 5 seconds |
| Hero text | On the page from the first moment, but behind the opening for about 2 seconds. **Measure this before launch:** it can make the page count as slower for Google |
| Reduced motion setting | Every scene shows its finished state, nothing drifts, and Lenis and ShaderGradient don't load |
| Tools | GSAP with ScrollTrigger, SplitText and DrawSVG; Lenis; ShaderGradient in Uses; Paper's shaders for the final rays, the dashboard logo and the footer heatmap. GSAP is free for commercial use under its own licence; the others are open source. The tilted sentence, the blurred list and the squircle corners follow ideas from Skiper UI 28, 44 and 63, written again for this page. The free version of Skiper UI asks for credit; it is in the code comments |

| Weight, compressed | Size | When it loads |
|---|---|---|
| Lenis | 7 KB | At once |
| ShaderGradient with three.js and React | 351 KB in the prototype. Somewhat less on the real site, which already has React | Only near Uses, on screens from 768 px, and not when the visitor saves data |
| Paper's three shaders | About 63 KB before compression | Only near the dashboard or the end |

**My advice on ShaderGradient:** it is the heaviest thing on the page. Before building, compare it with a gradient from Paper's shader library, which the site already uses for the heatmap. Keep whichever looks better on a slow laptop. Use ShaderGradient's built-in light: its other setting downloads a picture from the author's server for every visitor.

### Where the skill and our brand disagree

| The skill says | We do | Why |
|---|---|---|
| Flat backgrounds only | One coloured light, used as described above | Your references and the live site |
| No glows, no gradients (the `unslop` skill) | Kept in the hero, Uses and footer. Followed elsewhere: quiet buttons, no hype words, at most two buttons together | Your references. The skill also says to put the richness in one or two places |
| Hero text fades from white to grey, left to right | Followed, in the hero only | |
| Never a button like "Get" | Keep Get ⊕ | Your decision |
| Icons from Phosphor, Solar or Iconamoon | Our panel's own icons | The page must match the product it shows |
| Proof in the first screen, such as customer logos | The four AI names | We have no customers to quote yet |
| Questions marked up for search | Not marked up | Google stopped using it in May 2026 |

## 12. Sources and limits

- Style: Apple's three Pro pages linked in section 4, and [ai-design-skills](https://github.com/elayadesign/ai-design-skills).
- Copywriting: [Copyblogger's guide](https://copyblogger.com/copywriting-101/), [its headline lesson](https://copyblogger.com/how-to-write-headlines-that-work/), [its nine tips](https://copyblogger.com/copywriting-tips/) and [Jasper](https://www.jasper.ai/blog/learn-copywriting).
- Search: [Google on AI search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [Google on app structured data](https://developers.google.com/search/docs/appearance/structured-data/software-app), [Google's change log](https://developers.google.com/search/updates) and [OpenAI's crawlers](https://developers.openai.com/api/docs/bots).
- Competitors: [MemoryPlugin](https://www.memoryplugin.com/), [AI Context Flow on agencies](https://plurality.network/blogs/ai-memory-for-brand-voice-in-content-teams/) and [Unabyss on freelancers](https://unabyss.com/blog/structure-ai-context-for-client-work). MemoryPlugin speaks to everyone, as we now do; the other two linked pages speak to agencies and freelancers.
- Skills used: copywriting, seo-audit, ai-seo, schema and cro from `coreyhaines31/marketingskills`, and taste-copywriting.
- Not done: search volumes, Google rankings, Search Console data, a phone speed test, a trademark check, and any customer interview.
