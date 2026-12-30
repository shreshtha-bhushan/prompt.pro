/** Something small that stays in this browser, one entry for each person. Every part that shows it hears of a change. */
export function keep<T>(name: string, where: "localStorage" | "sessionStorage", empty: T) {
  const memory = new Map<string, { text: string | null; value: T }>();
  const all = new Set<() => void>();
  const key = (userId: string) => `promptpro_${name}:${userId}`;
  const stored = (userId: string): string | null | undefined => { try { return globalThis[where].getItem(key(userId)); } catch { return undefined; } };
  /** The same object until something changes */
  const read = (userId: string): T => {
    const text = stored(userId);
    const known = memory.get(userId);
    if (known && (text === undefined || text === known.text)) return known.value;
    let value = empty;
    try { if (text) value = { ...empty, ...JSON.parse(text) }; } catch { /* broken: as if it were empty */ }
    memory.set(userId, { text: text ?? null, value });
    return value;
  };
  const write = (userId: string, value: T) => {
    const text = Object.keys(value as object).length ? JSON.stringify(value) : null;
    try { if (text) globalThis[where].setItem(key(userId), text); else globalThis[where].removeItem(key(userId)); } catch { /* blocked or full: it stays until the page closes */ }
    memory.set(userId, { text: stored(userId) ?? null, value });
    for (const tell of all) tell();
  };
  const follow = (tell: () => void) => {
    all.add(tell);
    addEventListener("storage", tell); // another tab
    return () => { all.delete(tell); removeEventListener("storage", tell); };
  };
  return { read, write, follow, empty };
}
