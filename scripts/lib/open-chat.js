/** The four sites with a chat above the message box, from scripts/fixtures/replies. */
const fs = require('fs'); const path = require('path');

const SITES = ['ChatGPT', 'Claude', 'Gemini', 'Grok'];
const chat = (site) => fs.readFileSync(path.join(__dirname, '../fixtures/replies', `${site.toLowerCase()}.html`), 'utf8');
/** For `change` of openSite */
const withChat = (site) => (html) => html.replace('<main>', `<main style="height:auto">${chat(site)}`);

/** What the fixtures' last reply says, one line per line */
const REPLY = ['Sure! Here is a shorter version:', 'We measure every wall 🚀 today 🎉', 'Plan the visit', 'Draw the kitchen', 'npm run build', 'npm test', 'Book a free visit.'];
const lines = (text) => text.split(/\n+/).map((l) => l.trim()).filter(Boolean);

/** Makes the page look as if the last reply is still being written */
const WRITING = {
  ChatGPT: () => { [...document.querySelectorAll('[data-talvt-turn-state]')].at(-1).dataset.talvtTurnState = 'streaming'; },
  Claude: () => { [...document.querySelectorAll('[data-is-streaming]')].at(-1).dataset.isStreaming = 'true'; },
  Gemini: () => { [...document.querySelectorAll('[data-turn-status]')].at(-1).dataset.turnStatus = 'streaming'; },
  Grok: () => document.querySelector('#c').insertAdjacentHTML('beforeend', '<button type="button" aria-label="Stop model response"></button>')
};
/** Takes the last reply away: the user's message has no answer yet */
const unanswered = () => {
  const talk = document.querySelector('#talk'); const turn = talk.lastElementChild; // on ChatGPT the message and its answer
  (turn.querySelector('[data-chatgpt-assistant-response]') || turn).remove();
};

module.exports = { SITES, withChat, REPLY, lines, WRITING, unanswered };
