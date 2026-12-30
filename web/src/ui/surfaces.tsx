import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { prefersCalm } from './lib/motion';
import { focusBack, keepTabInside } from './focus';
import { Icon } from './icons';
import { Sheet } from './Sheet';
import { stage } from './stage';
import { useLowToast } from './Toast';

/**
 * What lies on top of the tabs: one page, and over it one drawer. A drawer can lead to another and back; the first one
 * stays as it was, with what someone typed in it.
 */
interface Drawer { title: string; body: ReactNode; id: number }
interface Surfaces {
  page: { open: (body: ReactNode, onClose?: () => void) => void; close: () => void; isOpen: boolean };
  sheet: { open: (title: string, body: ReactNode) => void; push: (title: string, body: ReactNode) => void; back: () => void; close: () => void; isOpen: boolean };
}

const Context = createContext<Surfaces | null>(null);
export function useSurfaces(): Surfaces {
  const surfaces = useContext(Context);
  if (!surfaces) throw new Error('useSurfaces outside SurfacesProvider');
  return surfaces;
}
export const useSheet = () => useSurfaces().sheet;
export const usePage = () => useSurfaces().page;

const PageOpen = createContext({ open: true, covered: false });
const LEAVE_MS = 220;

export function SurfacesProvider({ children, sheets = 'bottom' }: { children: ReactNode; sheets?: 'bottom' | 'center' }) {
  const [drawers, setDrawers] = useState<Drawer[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [page, setPage] = useState<{ body: ReactNode; id: number } | null>(null);
  const [pageOpen, setPageOpen] = useState(false);
  const count = useRef(0);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onClose = useRef<(() => void) | undefined>(undefined);

  const closePage = useCallback(() => {
    setPageOpen(false);
    clearTimeout(leaving.current);
    leaving.current = setTimeout(() => setPage(null), prefersCalm() ? 0 : LEAVE_MS);
    const tell = onClose.current;
    onClose.current = undefined;
    tell?.();
  }, []);

  const surfaces = useMemo<Surfaces>(() => ({
    page: {
      isOpen: pageOpen,
      open: (body, whenClosed) => {
        clearTimeout(leaving.current);
        onClose.current = whenClosed;
        setPage({ body, id: ++count.current });
        setPageOpen(true);
      },
      close: closePage
    },
    sheet: {
      isOpen: sheetOpen,
      open: (title, body) => { setDrawers([{ title, body, id: ++count.current }]); setSheetOpen(true); },
      push: (title, body) => setDrawers((all) => [...all, { title, body, id: ++count.current }]),
      back: () => setDrawers((all) => (all.length > 1 ? all.slice(0, -1) : all)),
      close: () => setSheetOpen(false)
    }
  }), [closePage, pageOpen, sheetOpen]);

  const top = drawers.at(-1);
  return (
    <Context value={surfaces}>
      <div className="app" inert={sheetOpen || pageOpen}>{children}</div>
      {page && <PageOpen value={{ open: pageOpen, covered: sheetOpen }} key={page.id}>{page.body}</PageOpen>}
      <Sheet title={top?.title ?? ''} open={sheetOpen} place={sheets} onClose={surfaces.sheet.close} onBack={drawers.length > 1 ? surfaces.sheet.back : undefined}>
        {drawers.map((d) => <div key={d.id} hidden={d !== top}>{d.body}</div>)}
      </Sheet>
    </Context>
  );
}

interface PageProps { title: string; actions?: ReactNode; foot?: ReactNode; busy?: boolean; behind?: ReactNode; children: ReactNode }

/** A page to work on something. It comes in from the right, over the tabs and the bottom bar. */
export function Page({ title, actions, foot, busy, behind, children }: PageProps) {
  const { open, covered } = useContext(PageOpen);
  const { close } = usePage();
  const el = useRef<HTMLElement>(null);
  const opener = useRef<() => void>(undefined);
  useLowToast(open && !foot);
  useLayoutEffect(() => {
    if (!open) return opener.current?.();
    opener.current = focusBack();
    el.current!.focus({ preventScroll: true });
  }, [open]);
  useLayoutEffect(() => stage.moving(el.current!), [open]);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close(); } else keepTabInside(e, el.current!);
  };
  return (
    <section ref={el} className={`push${foot ? ' has' : ''}${busy ? ' busy' : ''}${open ? '' : ' gone'}`} aria-label={title || undefined} tabIndex={-1} inert={!open || covered} onKeyDown={keys}>
      {behind}
      <div className="body">
        <div className="sheetbar">
          <button type="button" className="rd bare" aria-label="Back" onClick={close}><Icon name="back" /></button>
          <h2>{title}</h2>
          {actions}
        </div>
        {children}
      </div>
      {foot && <div className="foot">{foot}</div>}
    </section>
  );
}
