/** The project someone opened last, in this browser. The phone's Context tab opens it, and Studio starts with it. */
const key = (userId: string) => `promptpro_last_project:${userId}`;

/** An id, or null for General. Someone may have deleted that project since. */
export function readLastProject(userId: string | null | undefined): string | null {
  try { return (userId && localStorage.getItem(key(userId))) || null; } catch { return null; }
}
export function setLastProject(userId: string, id: string | null) {
  try { if (id) localStorage.setItem(key(userId), id); else localStorage.removeItem(key(userId)); } catch { /* storage is blocked or full */ }
}
