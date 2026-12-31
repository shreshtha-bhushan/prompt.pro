import type { fakeChrome } from './chrome';

type Note = Record<string, any>;

/** The service worker's notes, kept in the fake storage. Spread into `answers`, then call `on(c)`. */
export function noteWorker() {
  let c: ReturnType<typeof fakeChrome>;
  const db = () => c.data.promptDb as { contextBlocks: Note[] };
  const write = (blocks: Note[]) => { void c.api.storage.local.set({ promptDb: { ...db(), contextBlocks: blocks } }); };
  const state = () => ({
    ok: true,
    state: structuredClone({ accountId: c.data.authSession?.user.id ?? null, projects: c.data.projects, currentProjectId: c.data.currentProjectId, blocks: db().contextBlocks })
  });
  return {
    on: (chrome: ReturnType<typeof fakeChrome>) => { c = chrome; },
    answers: {
      GET_CONTEXT: () => state(),
      CONTEXT_SAVE_BLOCK: ({ forAccount, active, ...sent }: Note) => {
        if (forAccount !== state().state.accountId) return { ok: false, code: 'ACCOUNT_CHANGED', message: "You've switched accounts." };
        if (sent.projectId && !c.data.projects.some((p: Note) => p.id === sent.projectId)) return { ok: false, code: 'PROJECT_GONE', message: 'That project no longer exists. Choose another.' };
        const old = db().contextBlocks.find((b) => b.id === sent.id);
        if (!old && sent.kind && db().contextBlocks.some((b) => b.kind === sent.kind && b.projectId === sent.projectId)) return { ok: false, code: 'RULES_EXIST' };
        const block = { kind: null, ...old, ...sent, active: active ?? old?.active ?? !!sent.projectId };
        write(old ? db().contextBlocks.map((b) => (b === old ? block : b)) : [...db().contextBlocks, block]);
        return state();
      },
      CONTEXT_DELETE_BLOCK: ({ id }: Note) => { write(db().contextBlocks.filter((b) => b.id !== id)); return state(); },
      CONTEXT_SET_ACTIVE: ({ id, active }: Note) => { write(db().contextBlocks.map((b) => (b.id === id ? { ...b, active } : b))); return state(); },
      CONTEXT_SET_RULE: ({ id, rule, on }: Note) => { write(db().contextBlocks.map((b) => (b.id === id ? { ...b, off: [...(b.off ?? []).filter((words: string) => words !== rule), ...(on ? [] : [rule])] } : b))); return state(); }
    } as Record<string, any>
  };
}
