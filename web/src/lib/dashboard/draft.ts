/** A text on its way to Studio from another page, for one account. */
export interface Handed { text: string; projectId: string | null }
const key = (userId: string) => `promptpro_draft:${userId}`;
let kept: { userId: string; draft: Handed } | null = null; // where the browser keeps nothing

export function putDraft(userId: string, text: string, projectId: string | null): void {
  const draft = { text, projectId };
  try { sessionStorage.setItem(key(userId), JSON.stringify(draft)); } catch { kept = { userId, draft }; }
}

/** Hands it over once. */
export function takeDraft(userId: string): Handed | null {
  const here = kept?.userId === userId ? kept.draft : null;
  if (here) kept = null;
  try {
    const stored = sessionStorage.getItem(key(userId));
    sessionStorage.removeItem(key(userId));
    return stored ? JSON.parse(stored) : here;
  } catch { return here; }
}
