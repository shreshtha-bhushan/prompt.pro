import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChatProvider } from './lib/chat';
import { ask } from './lib/chrome';
import { GoProvider, useWays } from './lib/go';
import { followKeyboard } from './lib/motion';
import { planName } from './lib/plans';
import { StoreProvider, useStore } from './lib/store';
import { Context } from './screens/Context';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { Library } from './screens/Library';
import { syncAccount } from './screens/parts';
import { useRefused } from './lib/remove';
import { useUpgrades } from './screens/Upgrade';
import { Icon, Mark } from './ui/icons';
import { MenuProvider } from './ui/Menu';
import { NavBar, TABS, type Tab } from './ui/NavBar';
import { SurfacesProvider, usePage } from './ui/surfaces';
import { ToastProvider } from './ui/Toast';

export function App() {
  return <StoreProvider><ChatProvider><ForAccount /></ChatProvider></StoreProvider>;
}

/** Another account starts with a new app, so that nothing of the first one can stay on the screen. */
function ForAccount() {
  const { account } = useStore();
  const id = account?.id;
  useEffect(followKeyboard, []);
  // Without an account nothing is sent
  useEffect(() => { if (id) { void syncAccount(); void ask('REFRESH_ENTITLEMENT'); } }, [id]);
  return (
    <div className="pp" key={id ?? 'guest'}>
      <ToastProvider><GoProvider><MenuProvider><SurfacesProvider><Tabs /></SurfacesProvider></MenuProvider></GoProvider></ToastProvider>
    </div>
  );
}

function Tabs() {
  const { project } = useStore();
  const [tab, setTab] = useState<Tab>('home');
  /** A tab is made when it is first opened, and keeps its place after that. */
  const [seen, setSeen] = useState<Tab[]>(['home']);
  const [solid, setSolid] = useState<Partial<Record<Tab, boolean>>>({});
  const place = project?.name ?? 'General';
  const { isOpen: covered } = usePage();
  const upgrade = useUpgrades();
  useRefused();
  const go = (next: Tab) => { setTab(next); setSeen((all) => (all.includes(next) ? all : [...all, next])); };
  useWays({ tab: go, upgrade, signIn: () => {}, plans: () => { void ask('OPEN_UPGRADE'); } });
  // What was pressed may be on the tab that has just gone
  useEffect(() => {
    if (document.activeElement?.closest('[inert]')) document.querySelector<HTMLElement>('.nav [aria-selected=true]')?.focus({ preventScroll: true });
  }, [tab]);

  const screens: Record<Tab, ReactNode> = {
    home: <Home active={tab === 'home' && !covered} />,
    history: <History />,
    library: <Library />,
    context: <Context />
  };
  const isSolid = !!solid[tab];
  return <>
    <Header solid={isSolid} title={isSolid && tab !== 'home' ? (tab === 'context' ? place : TABS[tab]) : 'PromptPro'} />
    {seen.map((key) => (
      <Pane key={key} tab={key} active={key === tab} edge={key === 'home' ? 34 : 24} onSolid={(on) => setSolid((all) => ({ ...all, [key]: on }))}>{screens[key]}</Pane>
    ))}
    <div className="fade" />
    <NavBar tab={tab} onTab={go} />
  </>;
}

function Pane({ tab, active, edge, onSolid, children }: { tab: Tab; active: boolean; edge: number; onSolid: (on: boolean) => void; children: ReactNode }) {
  const was = useRef(false);
  return (
    <section className="pane" id={`p-${tab}`} role="tabpanel" aria-label={TABS[tab]} aria-hidden={!active || undefined} inert={!active}
      onScroll={(e) => { const on = e.currentTarget.scrollTop > edge; if (on !== was.current) onSolid((was.current = on)); }}>
      {children}
    </section>
  );
}

function Header({ title, solid }: { title: string; solid: boolean }) {
  const { account, plan, sync } = useStore();
  const waiting = sync?.state === 'syncing';
  const failed = sync?.state === 'error' || sync?.state === 'offline';
  const words = waiting ? 'Syncing' : 'Not synced';
  return (
    <header className={`head${solid ? ' solid' : ''}`}>
      <div className="logo"><Mark /><span>{title}</span></div>
      {account && plan.known && <span className="plan">{planName(plan.tier)}</span>}
      {account && (waiting || failed) && <span className={`sync${waiting ? ' wait' : ''}`} role="img" aria-label={words} title={words} />}
      <button type="button" className="face" aria-label="Profile and settings">{account ? initials(account.name || account.email) : <Icon name="person" size={19} />}</button>
    </header>
  );
}

const initials = (name: string) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0].toUpperCase()).join('');
