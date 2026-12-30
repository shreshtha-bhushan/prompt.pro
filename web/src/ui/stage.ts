/**
 * Only one movement asks for attention at a time. A signature movement (the star, the score) waits for a spatial one (a
 * page, a drawer) to end, and the other way round. A press ends what is running, so nobody waits for either.
 */
export type Level = 'signature' | 'spatial';
type Start = () => Animation | null;

let now: { level: Level; animation: Animation } | null = null;
let waiting: { level: Level; start: Start }[] = [];

function run(level: Level, start: Start) {
  if (now && now.level !== level) { waiting.push({ level, start }); return; }
  now?.animation.finish();
  play(level, start);
}

function play(level: Level, start: Start) {
  const animation = start();
  if (!animation) { now = null; next(); return; }
  const mine = { level, animation };
  now = mine;
  const ended = () => { if (now === mine) { now = null; next(); } };
  animation.finished.then(ended, ended);
}

function next() {
  const first = waiting.shift();
  if (first) play(first.level, first.start);
}

/** Nothing is left running, nor waiting to run. */
function end() {
  const left = waiting;
  waiting = [];
  now?.animation.finish();
  now = null;
  for (const { start } of left) start()?.finish();
}
// Next.js loads this file on its server too
if (typeof document !== 'undefined') for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, end, true);

/** Tells about a page or a drawer that styles.css moves. A press does not make it jump: it can be caught on its way. */
function moving(el: Element) {
  const slide = el.getAnimations?.().find((a) => (a as CSSTransition).transitionProperty === 'transform');
  if (slide) run('spatial', () => ({ finished: slide.finished, finish() {} }) as unknown as Animation);
}

export const stage = { run, moving };
