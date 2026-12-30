'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readLastProject } from '@/lib/dashboard/last-project';
import { PLACES, isHere, projectHref } from '@/lib/dashboard/places';
import type { SidebarData } from '@/lib/sidebar-data';
import { followKeyboard } from '@/ui/lib/motion';
import { MenuProvider } from '@/ui/Menu';
import { NavBar, type Tab } from '@/ui/NavBar';
import { SurfacesProvider } from '@/ui/surfaces';
import { ToastProvider } from '@/ui/Toast';
import { SidebarDataProvider, useSidebarData } from './data';
import { DbProvider, useDb } from './db';
import { PANE_PX, Room, usePhone, useSidebar } from './frame';
import { Search, SearchOpen, isSearchKey } from './Search';
import { Sidebar } from './Sidebar';

/** The dashboard's window. It stays while its pages change, and waits for no numbers. */
export function Shell({ userId, sidebar, children }: { userId: string; sidebar: Promise<SidebarData | null>; children: ReactNode }) {
  const phone = usePhone();
  useEffect(() => followKeyboard(), []);
  return (
    <div className="pp win">
      <MenuProvider><ToastProvider>
        <DbProvider userId={userId}><SidebarDataProvider first={sidebar}>
          <SurfacesProvider sheets={phone ? 'bottom' : 'center'}><Frame phone={phone}>{children}</Frame></SurfacesProvider>
        </SidebarDataProvider></DbProvider>
      </ToastProvider></MenuProvider>
    </div>
  );
}

const WRITES = 'input,textarea,select,[contenteditable]';

function Frame({ phone, children }: { phone: boolean; children: ReactNode }) {
  const { open, toggle } = useSidebar();
  const main = useRef<HTMLElement>(null);
  const [pane, setPane] = useState(true);
  const room = useMemo(() => ({ pane, phone }), [pane, phone]);
  const [searching, setSearching] = useState(false);
  const search = useCallback(() => setSearching(true), []);
  const stopSearch = useCallback(() => setSearching(false), []);

  useEffect(() => {
    const watch = new ResizeObserver((all) => setPane(all.at(-1)!.contentRect.width >= PANE_PX));
    watch.observe(main.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isSearchKey(e)) { e.preventDefault(); return setSearching((on) => !on); }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key !== '\\' && e.code !== 'Backslash')) return;
      e.preventDefault();
      if (!phone) toggle();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [phone, toggle]);

  // The button that was pressed is gone now. Its counterpart gets the focus, unless someone is writing.
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (!document.activeElement?.matches(WRITES)) document.querySelector<HTMLElement>(`[data-side=${open ? 'hide' : 'show'}]`)?.focus();
  }, [open]);

  return (
    <Room value={room}><SearchOpen value={search}>
      <a className="skip" href="#main">Skip to the page</a>
      <div className={`frame${open ? '' : ' wide'}`}>
        {!phone && <Sidebar />}
        <main ref={main} id="main" className="main" tabIndex={-1}>{children}</main>
        {phone && <Suspense fallback={<Tabs />}><TabsWithProject /></Suspense>}
      </div>
      {searching && <Search onClose={stopSearch} />}
    </SearchOpen></Room>
  );
}

function TabsWithProject() {
  const { userId } = useDb();
  const projects = useSidebarData()?.projects;
  const last = readLastProject(userId);
  return <Tabs project={projects?.some((p) => p.id === last) ? last : null} />;
}
function Tabs({ project = null }: { project?: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const places = PLACES.filter((p) => p.in.includes('phone'));
  const links = { ...Object.fromEntries(places.map((p) => [p.id, p.href])), context: projectHref(project) } as Record<Tab, string>;
  const here = places.find((p) => isHere(p, pathname, params))?.id as Tab | undefined;
  return <NavBar tab={here ?? null} links={links} onTab={(tab) => router.push(links[tab])} />;
}
