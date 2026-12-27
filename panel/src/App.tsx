import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChatProvider } from './lib/chat';
import { followKeyboard } from './lib/motion';
import { StoreProvider, useStore } from './lib/store';
import { Icon, Mark } from './ui/icons';
import { NavBar, TABS, type Tab } from './ui/NavBar';
import { Star } from './ui/Star';
import { SurfacesProvider } from './ui/surfaces';
import { ToastProvider } from './ui/Toast';

export function App() {
  return <StoreProvider><ChatProvider><ForAccount /></ChatProvider></StoreProvider>;
}

/** Another account starts with a new app, so that nothing of the first one can stay on the screen. */
function ForAccount() {
  const { account } = useStore();
  useEffect(followKeyboard, []);
  return (
    <div className="pp" key={account?.id ?? 'guest'}>
      <ToastProvider><SurfacesProvider><Tabs /></SurfacesProvider></ToastProvider>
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
  const go = (next: Tab) => { setTab(next); setSeen((all) => (all.includes(next) ? all : [...all, next])); };

  const screens: Record<Tab, ReactNode> = {
    home: <div className="hero"><Star place="home" /><h1>PromptPro</h1></div>,
    history: <div className="big"><h1>History</h1></div>,
    library: <div className="big"><h1>Library</h1></div>,
    context: <div className="big"><h1>{place}</h1></div>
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

export const PLAN_NAMES = { free: 'Free', plus: 'Plus', max: 'Ultra', admin: 'Admin' } as const;

function Header({ title, solid }: { title: string; solid: boolean }) {
  const { account, plan, sync } = useStore();
  const waiting = sync?.state === 'syncing';
  const failed = sync?.state === 'error' || sync?.state === 'offline';
  const words = waiting ? 'Syncing' : 'Not synced';
  return (
    <header className={`head${solid ? ' solid' : ''}`}>
      <div className="logo"><Mark /><span>{title}</span></div>
      {account && plan.known && <span className="plan">{PLAN_NAMES[plan.tier]}</span>}
      {account && (waiting || failed) && <span className={`sync${waiting ? ' wait' : ''}`} role="img" aria-label={words} title={words} />}
      <button type="button" className="face" aria-label="Profile and settings">{account ? initials(account.name || account.email) : <Icon name="person" size={19} />}</button>
    </header>
  );
}

const initials = (name: string) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0].toUpperCase()).join('');
