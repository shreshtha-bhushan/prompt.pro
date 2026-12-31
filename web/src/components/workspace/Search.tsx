'use client';
import { useRouter } from 'next/navigation';
import { createContext, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as Key } from 'react';
import { PLACES, projectHref } from '@/lib/dashboard/places';
import { findSaved, rankHits, type Hit, type HitKind } from '@/lib/dashboard/search';
import { Icon, type IconName } from '@/ui/icons';
import { useSidebarData } from './data';
import { useDb } from './db';

export const SearchOpen = createContext(() => {});
/** Opens the search over everything */
export const useSearch = () => useContext(SearchOpen);
export const isSearchKey = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';

const WAIT_MS = 150;
const PAGES: Hit[] = PLACES.filter((p) => p.id !== 'context').map((p) => ({ kind: 'page', id: p.id, title: p.label, href: p.href }));
const FIRST = new Set(PLACES.filter((p) => p.in.includes('sidebar')).map((p) => p.id));
const ACTIONS: Hit[] = [
  { kind: 'action', id: 'prompt', title: 'New prompt', href: '/dashboard/library?new=prompt' },
  { kind: 'action', id: 'note', title: 'New note', href: `${projectHref(null)}&new=note` },
  { kind: 'action', id: 'project', title: 'New project', href: '/dashboard/library?new=project' },
];
const GROUPS: [HitKind, string, IconName][] = [['page', 'Go to', 'home'], ['project', 'Projects', 'context'], ['note', 'Notes', 'context'], ['prompt', 'Prompts', 'library'], ['upgrade', 'History', 'history'], ['action', 'Do', 'plus']];

type Saved = { query: string; hits: Hit[] | 'failed' };

/** One field for everything. Pages and actions are found here at once, saved things on the server a moment later. */
export function Search({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => { dialog.current!.showModal(); }, []);
  // The page beneath gets the focus back from the browser, so it closes before it goes
  const close = () => dialog.current!.close();
  return (
    <dialog ref={dialog} className="spot" aria-label="Search" onClose={onClose} onPointerDown={(e) => { if (e.target === dialog.current) close(); }}>
      <Suspense fallback={<Field projects={[]} close={close} />}><WithProjects close={close} /></Suspense>
    </dialog>
  );
}
function WithProjects({ close }: { close: () => void }) {
  const projects = useSidebarData()?.projects;
  return <Field projects={projects ?? []} close={close} />;
}

function Field({ projects, close }: { projects: { id: string; name: string }[]; close: () => void }) {
  const { db, userId } = useDb();
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const [saved, setSaved] = useState<Saved>();
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const query = typed.trim();

  useEffect(() => {
    if (!query) return;
    const stop = new AbortController();
    const tell = (hits: Saved['hits']) => { if (!stop.signal.aborted) setSaved({ query, hits }); };
    const timer = setTimeout(() => { findSaved(db, userId, query, stop.signal).then(tell, () => tell('failed')); }, WAIT_MS);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [query, userId, db]);

  // What was found for the last word stays until the next answer is there
  const found = query && saved ? saved.hits : [];
  const hits = useMemo(() => {
    const here: Hit[] = [
      ...(query ? PAGES : PAGES.filter((p) => FIRST.has(p.id))),
      ...[{ id: null, name: 'General' }, ...projects].map((p): Hit => ({ kind: 'project', id: p.id ?? 'general', title: p.name, href: projectHref(p.id) })),
      ...ACTIONS,
    ];
    const all = rankHits(query, [...here, ...(found === 'failed' ? [] : found.map((h) => (h.projectId ? { ...h, hint: projects.find((p) => p.id === h.projectId)?.name } : h)))]);
    return GROUPS.flatMap(([kind]) => all.filter((h) => h.kind === kind).slice(0, kind === 'page' ? 8 : 5));
  }, [query, projects, found]);
  const chosen = Math.min(at, hits.length - 1);

  const go = (hit: Hit | undefined) => { if (!hit?.href) return; close(); router.push(hit.href); };
  const point = (to: number) => {
    const next = (to + hits.length) % hits.length;
    setAt(next);
    list.current?.querySelector(`#hit-${next}`)?.scrollIntoView({ block: 'nearest' });
  };
  const keys = (e: Key) => {
    if (e.nativeEvent.isComposing || !hits.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); point(chosen + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); point(chosen - 1); }
    if (e.key === 'Enter') { e.preventDefault(); go(hits[chosen]); }
  };

  const answered = saved?.query === query;
  const told = !query ? '' : found === 'failed' && answered ? 'Saved items can’t be searched right now. Check your connection.' : answered && !hits.length ? `No matches for “${query}”` : '';
  return <>
    <label>
      <Icon name="find" size={22} />
      <input autoFocus type="text" role="combobox" placeholder="Search PromptPro" aria-label="Search pages, projects, notes, prompts and history" aria-expanded={hits.length > 0} aria-controls="hits" aria-activedescendant={hits.length ? `hit-${chosen}` : undefined} autoComplete="off" spellCheck={false} maxLength={200}
        value={typed} onChange={(e) => { setTyped(e.target.value); setAt(0); }} onKeyDown={keys} />
    </label>
    <div ref={list} className="res" id="hits" role="listbox" aria-label="Results" hidden={!hits.length}>
      {GROUPS.map(([kind, name, icon]) => {
        const some = hits.map((hit, i) => ({ hit, i })).filter(({ hit }) => hit.kind === kind);
        return some.length > 0 && (
          <div key={kind} role="group" aria-labelledby={`hits-${kind}`}>
            <h3 id={`hits-${kind}`}>{name}</h3>
            {some.map(({ hit, i }) => (
              <div key={hit.id} role="option" id={`hit-${i}`} aria-selected={i === chosen} onPointerMove={() => { if (i !== chosen) setAt(i); }} onClick={() => go(hit)}>
                <Icon name={kind === 'page' ? PLACES.find((p) => p.id === hit.id)!.icon : icon} size={18} /><b>{hit.title}</b>{hit.hint && <>{' '}<small>{hit.hint}</small></>}
              </div>
            ))}
          </div>
        );
      })}
    </div>
    <p role="status">{told}</p>
  </>;
}
