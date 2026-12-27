# Competitor findings

26 December 2026. Desk research only: no competitor product was installed or tried. Figures marked † are the company's own claims.

> **Updated later the same day** in [the direction document](2026-12-26-direction.md), after reading all 26 AppSumo reviews. Two points below are out of date: point 4 (two reviewers do work across several clients), and "keeping context up to date" as an open gap (MemoryPlugin advertises flagging out-of-date facts).

## The short version

1. **Storing context per client is already free.** ChatGPT Free allows unlimited projects, each with its own instructions, 5 files and optional project-only memory. Claude Free allows 5 projects. "A place to keep each client's context" is not a product on its own.
2. **Three problems look less solved:** keeping context up to date, using it across several AI tools, and making the AI actually follow it.
3. **People do use several AI tools,** at least in marketing. That supports testing freelancers and agencies first.
4. **Nobody in the reviews we could read called themselves a freelancer or agency.** One buyer works across several clients. This segment is still a guess.

## Built-in projects: the real competitor

| | ChatGPT | Claude |
|---|---|---|
| Free projects | Unlimited | 5 |
| Files on Free | 5 per project | Limit not stated |
| Instructions per project | Yes | Yes |
| Keeps clients apart | Yes, with project-only memory | Partly; one guide advises turning off account memory |
| Sharing | All plans; 5 people on Free | Team and Enterprise only |
| Cheapest paid plan | Not checked | $20 a month, or $17 billed yearly |

Sources: [ChatGPT projects](https://help.openai.com/en/articles/10169521-using-projects-in-chatgpt), [Claude projects](https://support.claude.com/en/articles/9517075-what-are-projects), [Claude pricing](https://claude.com/pricing).

**A freelancer who uses only ChatGPT is already well served for free.** Don't target them.

Where these fall short:

- **They stop at their own tool.** A ChatGPT project does nothing in Claude.
- **Instructions get ignored.** Users report this on [OpenAI's forum](https://community.openai.com/t/significant-decline-in-chatgpt-reliability-project-instructions-unsolicited-image-generation-and-workflow-failures/1420321), [more than once](https://community.openai.com/t/error-in-following-project-instructions/1447796).
- **They change without warning.** Claude users complain that their [old projects were converted](https://github.com/anthropics/claude-code/issues/101369) to a new kind. Google says [Gems go away](https://support.google.com/gemini/answer/15146780) on personal accounts from November 2026.

## Direct competitors

| | AI Context Flow | MemoryPlugin | Supermemory extension |
|---|---|---|---|
| Users | About 3,000 | 9,100+ † | 8,000 when removed |
| Rating | 5.0 on Chrome (72 ratings); 4.5 on AppSumo (26 reviews) | 4.5 from 100+ reviews † | 3.4 (46 ratings) |
| Price | Free, $10, $20 a month | $10, $15, $24 a month † | n/a |
| Groups context | Yes, "buckets" | Yes, "buckets" | Not checked |
| AI sites | ChatGPT, Claude, Gemini, Perplexity, Grok | 21+ tools † | Not checked |
| Status | Updated 12 November 2026 | Active | Left the Chrome store on 9 September 2026 |

Notes:

- **MemoryPlugin is bigger than AI Context Flow**, which we had treated as the main rival. A competitor quotes a different price for it ($89 a year), so check before relying on either.
- **MemoryPlugin reportedly had a security incident** on 26 November 2026 and went offline to contain it. The only source is [a competitor's blog](https://plurality.network/blogs/best-universal-ai-memory-extensions-2026/). We found no statement from MemoryPlugin itself.
- **Supermemory changed direction** to [memory for AI agents](https://supermemory.ai/blog/an-update-to-supermemory/). It said its closed products had active customers. It gave no reason for removing the extension.
- **AI Context Flow sold 312 lifetime deals** at $59 and up on [AppSumo](https://appsumo.com/products/ai-context-flow/). Its FAQ already describes one bucket per client for freelancers, and it has a "Consultants & Agencies" page. **It is already pitching our preferred segment.**

Sources: [AI Context Flow on Chrome](https://chromewebstore.google.com/detail/ai-context-flow-use-your/cfegfckldnmbdnimjgfamhjnmjpcmgnf), [MemoryPlugin](https://www.memoryplugin.com/), [Supermemory history](https://chrome-stats.com/d/afpgkkipfdpeaflnpoaffkcankadgjfc).

### What buyers complain about

We could read 7 of AI Context Flow's 26 AppSumo reviews, and about 50 Chrome reviews on a [mirror site](https://extpose.com/ext/cfegfckldnmbdnimjgfamhjnmjpcmgnf/en).

| Complaint | Reviews (of 7) | Fixed since? |
|---|---|---|
| Hard to manage saved context: no subfolders, sorting, export or partial edits | 1 | Partly; more promised |
| Gives back AI summaries, not the original text | 1 | Yes, says the company |
| Daily credits run out fast | 1 | Changed, says the company |
| Confusing interface, too few tutorials | 1 | Not known |
| Mixes languages when a client works in two | 1 | Being looked at |
| Slow updates and unanswered emails | 1 | Not known |

One review each is an anecdote, not a pattern. The Chrome reviews are almost all short praise, and 17 of the 50 arrived within five days, so they say little. Their main themes were not re-explaining things (about 15) and better prompts (about 14). **Prompt improvement is still something people praise.**

## Signs of real demand

- In a July 2026 survey of [681 marketers](https://aisociety.socialmediaexaminer.com/2026-ai-report/), 81% used ChatGPT, 65% Claude and 60% Gemini.
- In [another of 184](https://www.writtenlyhub.com/news/claude-use-among-marketers-basis-), 74.5% used ChatGPT and 72.3% Claude, so at least 47% used both.
- A [guide for one-person agencies](https://genai.online/blog/how-im-running-a-stack-of-clients-solo-using-an-ai-operating-layer-per-client-wh) with about five clients says client files are kept up by hand and go out of date if left for two weeks.
- A [marketing software company](https://scout7.ai/academy/marketing-agency/how-to-keep-client-brand-voices-separate-when-using-ai) describes one client's phrases turning up in another client's post. Its fix is manual: a voice file per client, updated weekly, and scoring each draft against every client.

The last two sell to this audience, so treat them as leads. We found no Reddit threads from freelancers about this.

## What this means for the three directions

| Direction | View now |
|---|---|
| A. Portable context | Weakest. Several products do it, two of them with paid plans and thousands of users. |
| **B. Client-aware workspace** | **Still the best first test, but not as storage.** Test the three gaps below. |
| C. Repeatable workflows | No new evidence. Listen for it in the interviews. |

The gaps to test, as guesses:

1. **Upkeep:** "My client files are always out of date."
2. **Across tools:** "I use ChatGPT and Claude for the same client and keep both set up."
3. **Following the rules:** "It has the brand guide and still gets it wrong, so I check everything."

Gap 3 is the most interesting for PromptPro. The current engine already checks a rewritten prompt against the user's "do not" rules. Checking an AI's *answer* against a client's rules would be new work, and none of the products above claims to do it on the pages we read.

## Not covered

- Hands-on use of any product. The discovery kit has a 45-minute test for this.
- 19 of AI Context Flow's 26 AppSumo reviews, and any independent MemoryPlugin reviews.
- Brand tools such as Jasper, which has voices per client. Review sites disagree on its limits and prices.
