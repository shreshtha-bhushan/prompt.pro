# Discovery kit

For the 7 to 14 day discovery phase. The question to answer: **what do people juggling several clients need that ChatGPT, Claude and AI Context Flow still don't give them?**

## Who to talk to

**Main group, 10 people.** All three must be true:

- Does paid work for 3 or more clients.
- Uses AI for that work at least weekly.
- Used at least 2 AI tools in the last two weeks.

**Comparison group, 5 people:** developers or founders who use several AI tools on long projects.

If someone uses only ChatGPT, a short chat is fine, but don't count them. Its free projects already cover most of what they need.

Stop after the first 5 and read your notes. If a question isn't teaching you anything, change it.

## Messages

Check each subreddit's rules first. Say you're building something: people find out anyway.

**To KadenzoSocial**

> Your comment about keeping rules, brand voice and past decisions in text files was the most useful reply I got. I'm trying to understand that problem before I build anything more. Could I ask how those files work day to day? Chat here or a 20-minute call, whichever is easier. Nothing to sell.

**To other people who replied**

> Thanks for your reply on my post. You mentioned [their point]. What happened the last time you ran into that?

**New post for freelancers**

> Freelancers with several clients: how do you keep each client's voice and rules straight when you use AI? I'm researching this for a tool I'm working on, and I'd like to hear what you actually do, even if it's messy. No link, no pitch.

## The conversation (about 25 minutes)

Ask permission to take notes. Ask them not to share anything confidential about clients.

The earlier draft asked "Do you find yourself explaining the same things over and over?" Most people will politely say yes to that. Ask about the last time something happened instead, and let them bring up the problem.

**1. Their work (5 min)**

- What kind of clients do you have, and how many right now?
- Tell me about the last piece of client work you used AI for. Start from opening the tool.

**2. The details (12 min)**

- How did the AI know about that client?
- Which other AI tools did you use for the same client? Why those?
- What did you change in what it gave you?
- When did you last update what you've saved about that client? What made you do it?
- When did a client last send something back? What was wrong with it?

*Good follow-ups: "What did you do next?" "How often does that happen?" "Can you show me?"*

**3. What they've tried (5 min)**

- What have you tried to make this easier?
- What did you stop using, and why?
- **Only now**, if they haven't mentioned them: have you tried ChatGPT or Claude projects, or an extension like AI Context Flow or MemoryPlugin?

**4. What it's worth (3 min)**

- Roughly how long did that part take last week?
- What do you pay for now to help with client work?
- Who else should I talk to?

**Don't** describe PromptPro, ask "would you use this?", or defend it. If they ask what you're building, tell them at the end.

## Notes: one per person, the same day

```
Date:              Group: main / comparison
Work and number of clients:
AI tools used in the last two weeks:
Used 2+ tools for the SAME client?   yes / no
Last example they described:

Raised without prompting (tick):
  [ ] Client files out of date
  [ ] Setting up the same client in several tools
  [ ] AI ignored the rules / heavy checking
  [ ] Mixed up two clients
  [ ] Something else:

What they do today, and how long it takes:
What they pay for:
Best quote, in their words:
Would they try a paid pilot?   asked and said yes / no / not asked
```

Tick a box only if they raised it **before** you did.

## When to decide

These numbers are proposals, not industry benchmarks. Agree them before the first interview so the results can't move them.

| Signal | Go ahead if, out of the 10 main interviews | Stop if |
|---|---|---|
| Same problem, raised unprompted | 6 or more | 3 or fewer |
| 2+ AI tools for the same client | 5 or more | 2 or fewer |
| Already spending time or money on a workaround | 5 or more | 2 or fewer |
| Agree to a paid pilot | 3 or more | None |

- **All four pass:** design a small prototype around the problem they raised most. The project picker design may fit, or may not.
- **Any one hits "stop":** don't build for this group. Compare with the other five interviews first.
- **In between:** 5 more interviews on the unclear point.

Interviews show the problem is real. Only repeat use of a prototype and actual payment show the solution is.

## Hands-on competitor test (45 minutes)

Use a made-up client, never a real client's information. Set one up in ChatGPT Projects, Claude Projects, AI Context Flow and MemoryPlugin.

**The client:** Bramble & Co, a neighbourhood bakery. Warm and plain-spoken. Never use "artisan" or exclamation marks. Always mention opening hours. Closed on Mondays.

**A second client, to test mix-ups:** Northbeam, an accounting firm. Formal. Never use contractions.

| Test | What to write down |
|---|---|
| Set up both clients | Minutes, and where you got stuck |
| Ask for a social post for each | Which rules were broken |
| Change the bakery to "closed on Tuesdays" | How many places you had to change it |
| Ask for the post again in a second AI tool | Whether it knew the new rule |
| Write five more bakery posts in one chat | When it started breaking rules |
| Export or delete everything | Whether you could |

The third to fifth tests are the ones that matter: they match the three gaps in the [competitor findings](2026-12-26-competitor-findings.md).

## Sprint checklist

- [x] Fix and reproduce the context sync bug
- [x] Check production upgrades and rate limiting (upgrades still need action)
- [x] Competitor research from public pages
- [x] Read the available competitor reviews
- [ ] Hands-on competitor test
- [ ] Reply to KadenzoSocial and the other Reddit respondents
- [ ] First 5 main interviews, then review the questions
- [ ] 5 more main interviews and 5 comparison interviews
- [ ] Score against the table and decide
