import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChatProvider } from './lib/chat';
import { ask } from './lib/chrome';
import { GoProvider, useWays } from './lib/go';
import { followKeyboard } from './lib/motion';
import { planName } from './lib/plans';
import { SignInProvider, useSignIn } from './lib/signIn';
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
import { ToastProvider, useToast } from './ui/Toast';
import { count } from './lib/format';
import { useWelcome, Welcome } from './screens/Welcome';

export function App() {
  return <StoreProvider><ChatProvider><SignInProvider><ForAccount /></SignInProvider></ChatProvider></StoreProvider>;
}

/**
 * When an account goes away or another one comes, the app starts again, so that nothing of the first one can stay on the
 * screen. It also does after a sign-in that this window waited for. A guest who gets an account otherwise loses nothing.
 */
function ForAccount() {
  const store = useStore();
  const { done } = useSignIn();
  const id = store.account?.id ?? null;
  const view = useWelcome();
  const [was, setWas] = useState(id);
  const [start, setStart] = useState(0);
  const guest = store.loading || id ? '' : list([[store.history.length, 'upgrade'], [store.library.length, 'prompt'], [store.blocks.length, 'note']]);
  const [guests, setGuests] = useState('');
  const [added, setAdded] = useState('');
  if (!id && guest !== guests) setGuests(guest);
  if (was !== id) {
    setWas(id);
    if (was) { setStart(start + 1); setAdded(''); }
  }
  useEffect(followKeyboard, []);
  // Without an account nothing is sent
  useEffect(() => {
    if (!id) return;
    void syncAccount().then((ok) => { if (ok && guests) setAdded(guests); setGuests(''); });
    void ask('REFRESH_ENTITLEMENT');
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps -- what the guest had when the account came
  return (
    <div className="pp" key={`${start}.${done}`}>
      <ToastProvider><GoProvider><MenuProvider>
        {store.loading || store.firstUse.welcomed ? <div className="all" inert={!!view} aria-hidden={!!view || undefined}><SurfacesProvider><Tabs /></SurfacesProvider></div> : null}
        <Welcome view={view} />
        {!view && added && <Added what={added} />}
      </MenuProvider></GoProvider></ToastProvider>
    </div>
  );
}

/** "3 upgrades, 1 prompt and 2 notes", without what there is none of */
const list = (things: [number, string][]) => {
  const all = things.filter(([n]) => n).map(([n, thing]) => count(n, thing));
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0] ?? '';
};

/** Says once where the things made without an account are now. */
function Added({ what }: { what: string }) {
  const toast = useToast();
  useEffect(() => { toast(`Added to your account: ${what}`); }, [toast, what]);
  return null;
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
  const signIn = useSignIn();
  useRefused();
  const go = (next: Tab) => { setTab(next); setSeen((all) => (all.includes(next) ? all : [...all, next])); };
  useWays({ tab: go, upgrade, signIn: signIn.start, plans: () => { void ask('OPEN_UPGRADE'); } });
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
