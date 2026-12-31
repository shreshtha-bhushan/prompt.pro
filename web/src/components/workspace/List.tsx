'use client';
import { useEffect, useRef, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Find } from '@/ui/Find';
import { Icon, type IconName } from '@/ui/icons';
import { SwipeRow } from '@/ui/SwipeRow';

/** One line of a list. It is a real link, so it can also be opened in a new tab. With `away` it slides to the left to be deleted, after a question. */
export function ListRow({ id, href, title, note, end, here, onOpen, onMenu, away, children }: { id: string; href: string; title: string; note?: ReactNode; end?: ReactNode; here: boolean; onOpen: () => void; onMenu: (from: HTMLElement, at: { x: number; y: number }, keys: boolean) => void; away?: { ask: () => Promise<boolean>; run: () => void }; children?: ReactNode }) {
  const link = useRef<HTMLAnchorElement>(null);
  const menu = (e: MouseEvent) => {
    e.preventDefault();
    const keys = e.button !== 2; // the menu key
    const box = link.current!.getBoundingClientRect();
    onMenu(link.current!, keys ? { x: box.left + 24, y: box.bottom - 8 } : { x: e.clientX, y: e.clientY }, keys);
  };
  return (
    <SwipeRow id={id} right={away && { label: 'Delete', pageKey: true, ...away }}><div className={`lr${here ? ' sel' : ''}`} onContextMenu={menu}>
      <a ref={link} href={href} draggable={false} data-row={id} aria-current={here || undefined} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); onOpen(); }}>
        <span className="tx"><b>{title}</b>{note && <small>{note}</small>}</span>
        {end}
      </a>
      {children}
    </div></SwipeRow>
  );
}

/** Before and after. Nothing without both. */
export const Score = ({ before, after }: { before: number | null; after: number | null }) => before === null || after === null ? null
  : <span className="score" role="img" aria-label={`Score ${before} before, ${after} after`}>{before}<Icon name="next" size={11} /><b>{after}</b></span>;

export const FindBar = ({ ref, children, ...find }: { label: string; value: string; onChange: (value: string) => void; ref?: Ref<HTMLInputElement>; children?: ReactNode }) => <div className="lh"><Find ref={ref} {...find} />{children}</div>;

export const Empty = ({ icon, title, children, action }: { icon: IconName; title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="none"><Icon name={icon} size={34} /><h2>{title}</h2><p>{children}</p>{action}</div>
);

export const focusRow = (id: string) => {
  const row = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);
  row?.focus({ preventScroll: true });
  row?.closest('.lr')?.scrollIntoView?.({ block: 'nearest' });
};
/** The list is on screen: with too little room, an open item takes its place. */
export const listShows = () => { const list = document.querySelector('.pn.list'); return !!list && getComputedStyle(list).display !== 'none'; };

interface Keys { ids: string[]; now: string | null; open: (id: string) => void; del: (id: string) => void }
/** Arrow up and down, Delete, and / for the search field. Only while the focus is in the list or nowhere, and nobody is writing. */
export function useListKeys(keys: Keys) {
  const latest = useRef(keys);
  useEffect(() => { latest.current = keys; });
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || at.matches('input,textarea,select,[contenteditable]') || !listShows()) return;
      if (at !== document.body && !at.closest('.main')) return;
      const { ids, now, open, del } = latest.current;
      if (e.key === '/') { const find = document.querySelector<HTMLElement>('.pn.list [type=search]'); if (find) { e.preventDefault(); find.focus(); } return; }
      if (at !== document.body && !at.closest('.pn.list')) return;
      if (e.key === 'Delete' && now) { e.preventDefault(); return del(now); }
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step || !ids.length) return;
      e.preventDefault();
      const to = ids[Math.min(ids.length - 1, Math.max(0, now === null ? 0 : ids.indexOf(now) + step))];
      open(to);
      focusRow(to);
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);
}

/** At the end of a list that has more. It loads by itself when it comes near; the button is for when that failed, and for the keyboard. */
export function Older({ children, failed, onMore }: { children: string; failed: boolean; onMore: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const latest = useRef(onMore);
  useEffect(() => { latest.current = onMore; });
  useEffect(() => {
    if (failed) return;
    const watch = new IntersectionObserver((all) => { if (all.some((one) => one.isIntersecting)) latest.current(); }, { root: button.current!.closest('.pn'), rootMargin: '800px' });
    watch.observe(button.current!);
    return () => watch.disconnect();
  }, [failed]);
  return <>
    {failed && <p className="why" role="status">Couldn’t load more. Check your connection.</p>}
    <button ref={button} type="button" className="ghost wide older" onClick={onMore}>{failed ? 'Try again' : children}</button>
  </>;
}
