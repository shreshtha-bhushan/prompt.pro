# Direction: client context first, rule checks second

26 December 2026. Status: **final.** Approved by Shreshtha on 26 December 2026. Based on public reviews and web pages. No competitor product was installed, and no customer has been interviewed.

## The direction

**PromptPro keeps each client's context separate and puts the right one into any AI chat.**

- **For:** freelancers, consultants and small agencies with several clients who use more than one AI tool.
- **Main job:** choose a client, see exactly what will be added, and attach it in ChatGPT, Claude, Gemini or Perplexity.
- **Supporting features:** prompt improvement (exists today), and later a **Check reply** button that tests an answer against that client's rules.
- **Not:** automatic memory, a knowledge base, or a compliance product.

A client's rules are part of its context, so checking them needs no separate product or pitch.

## Why checking is not the lead

- **None of AI Context Flow's 26 AppSumo reviewers asked for it.** They asked for better ways to organise and combine context.
- The problem is real elsewhere: seven people in [one OpenAI thread](https://community.openai.com/t/projects-are-great-but-instructions-get-ignored/1112339) say ChatGPT ignores project instructions. They wanted the instructions followed. Nobody there asked for a checking tool.
- Brand-rule checking already exists for companies, for example [Acrolinx](https://chromewebstore.google.com/detail/acrolinx-for-chrome/pgenbnkcpmebbcoeeekefkmblmblppbj). Whether it works well inside ChatGPT is not known.

## What reviewers say

### AI Context Flow: all 26 AppSumo reviews read

20 gave five stars, 2 gave four, 3 gave three and 1 gave one. One reviewer can appear in several rows.

| Request or complaint | Reviewers | Status |
|---|---|---|
| More structure: levels below a bucket, sorting, tags | 5 | Sub-folders "planned" in August; nothing found since |
| More sources: websites, files, YouTube, Google Drive | 5 | Partly there; Drive only discussed in May |
| Combine several contexts, or choose exactly which parts are used | 3 | One bucket per prompt in April; now unclear |
| See the full saved text, not a summary | 3 | Fixed in June |
| Set the language of summaries | 2 | Under discussion in June |
| Daily credits run out | 1 | Company says it was improved |
| Bulk export and email replies | 1 | Export is now advertised |

Source: [AppSumo reviews](https://appsumo.com/products/ai-context-flow/reviews/).

Two reviewers describe working across several clients, and one of them is an independent consultant. A third uses managing five brands as an example. **All three want this kind of product, but the first two gave AI Context Flow five stars.** The segment is real and already has a product it likes.

The consultant's favourite feature was **saving decisions from a chat back to the right client**. PromptPro can't do that today.

### MemoryPlugin

Independent reviews are scarce: [five on a mirror site](https://chrome-stats.com/d/iaelpdacgkkhecjoojjgkhiengnbjacd/reviews), one negative, saying it is not automatic and not intuitive. Its own site claims 100+ reviews at 4.5.

### Other signals

- **Unwanted memory.** In a [Hacker News thread on Claude's memory](https://news.ycombinator.com/item?id=45684134), about six people complained of irrelevant memories and about six wanted more control. About four found memory helpful. Only part of the thread was read in full.
- **Trust.** Mem0 says an attacker [accessed 721 accounts](https://mem0.ai/blog/postmortem-december-2026-security-incident) in December and read memories in a small number of them.
- **MemoryPlugin's status page** shows an [outage of 2 days 5 hours](https://memoryplugin.cronitorstatus.com/history) from 26 November. A [competitor](https://plurality.network/blogs/best-universal-ai-memory-extensions-2026/) says an attacker caused it, and that MemoryPlugin told users no memories were exposed. We found no public statement from MemoryPlugin.
- **Products disappear.** Mem0 [archived its browser extension](https://github.com/mem0ai/mem0-chrome-extension) in March 2026, and Supermemory's left the Chrome store in September.

## Gaps, ranked

| Gap | Evidence | Fit with PromptPro |
|---|---|---|
| **1. Combine a client with a reusable playbook**, such as "Acme" plus "how we write newsletters" | Good: 3 reviewers | Already in the picker design: project blocks plus "All projects" blocks |
| **2. See and control what is sent** | Good: reviews and Hacker News | In the picker design: tick, attach, then read or edit it in the message box. Upgrade doesn't name the blocks it uses today; the design now adds that |
| **3. Simple client structure** | Good: 5 reviewers | Partly: client, then blocks. No level for products or campaigns |
| **4. Save a decision back to a client** | One strong review; AI Context Flow does it | Missing |
| **5. Check a reply against the client's rules** | Medium: complaints about ChatGPT, no direct requests | New work. Today's checks only compare a prompt with its rewrite |

**Not gaps any more:** export, team sharing, per-client buckets and version history. MemoryPlugin also advertises flagging out-of-date facts, so "upkeep" is weaker than our earlier findings said.

**None of this is hard to copy.** AI Context Flow is one release away from closing gaps 1 to 3. The bet is on being simpler for client work, not on owning a feature.

## What to build, in order

1. **Release the reliability fixes** on `fix/p0-concurrency`. Losing or mixing context would sink this direction.
2. **The project picker**, as [designed](../superpowers/specs/2026-12-26-project-picker-design.md). The design is approved (26 December).
3. **Save to client:** select text in a chat and save it as a block.
4. **Check reply:** a button, never automatic. Start with word limits, banned words, emojis and required phrases, which need no AI.

**Leave out:** automatic memory, website and YouTube import, tone scoring, percentage scores, client contamination detection, team features and the rebrand.

A percentage score suggests precision the checks don't have. "2 of 6 rules broken" with the exact words highlighted is clearer.

**On privacy, promise only what is true.** Attach works on the device, but projects are stored in the user's account, as at the competitors. Don't claim to be safer than them.

## What would change this

Interviews now decide the details, not whether to look for a new direction. This replaces the go/stop table in the [discovery kit](discovery-kit.md); its questions and notes template still apply. Reopen the direction only if:

- 2 or fewer of the 10 main interviewees use two AI tools for the same client, or
- none agree to a paid pilot, or
- testers attach context on only one site, or stop after the first few days.

If most interviewees raise "I check everything the AI writes" unprompted, move Check reply ahead of Save to client.

## Not checked

- Any competitor hands-on. The first thing to test is whether AI Context Flow can now combine buckets.
- Chrome Web Store reviews at the source, which could not be opened here.
- Reddit threads: searches returned none.
- Writer and Jasper as checking tools for small teams.
