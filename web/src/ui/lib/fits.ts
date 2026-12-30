/** How much of each note an upgrade reads. The same limits as CONTEXT_MAX_* in background/service-worker.js. */
export const LIMITS = { notes: 10, each: 4000, all: 12000 };

export interface Fit { title: string; used: number; size: number }

export function fits(blocks: { title: string; content: string }[]): Fit[] {
  let room = LIMITS.all;
  return blocks.map(({ title, content }, i) => {
    const used = i < LIMITS.notes ? Math.min(content.length, LIMITS.each, room) : 0;
    room -= used;
    return { title, used, size: content.length };
  });
}
