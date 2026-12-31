'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { PLACES, isHere, projectHere, projectHref, type Place } from '@/lib/dashboard/places';
import { planLabel } from '@/lib/plans';
import { Icon, Mark, type IconName } from '@/ui/icons';
import { resets } from '@/ui/lib/format';
import { Ticker } from '@/ui/Ticker';
import { AccountMenu, Face } from './AccountMenu';
import { useSidebarData } from './data';
import { useShortcut, useSidebar } from './frame';
import { Go } from './Go';
import { useNow } from './now';
import { useSearch } from './Search';

export function Sidebar() {
  const { open, toggle } = useSidebar();
  const shortcut = useShortcut();
  const search = useSearch();
  return (
    <aside className="side" aria-label="Sidebar" inert={!open}>
      <div className="brand">
        <Mark size={17} className="mark" /><span>PromptPro</span>
        <span className="badge"><Suspense><Plan /></Suspense></span>
        <button type="button" className="ib" data-side="hide" aria-label="Hide sidebar" title={`Hide sidebar (${shortcut('\\')})`} onClick={toggle}><Icon name="bar" size={18} /></button>
      </div>
      <button type="button" className="seek" onClick={search}><Icon name="find" size={16} /><span>Search</span><kbd>{shortcut('K')}</kbd></button>
      <nav aria-label="Main">
        <Pages />
        <div className="sh"><h2>Projects</h2><Go className="ib" href="/dashboard/library?new=project" aria-label="New project" title="New project"><Icon name="plus" size={16} /></Go></div>
        <ProjectLink id={null} name="General" />
        <Suspense><Projects /></Suspense>
      </nav>
      <div className="below">
        <div className="credbox"><Suspense fallback={<Bones />}><Credits /></Suspense></div>
        <AccountMenu trigger={<button type="button" className="me"><Face /><Suspense fallback={<b />}><Name /></Suspense><Icon name="updown" size={15} /></button>} />
      </div>
    </aside>
  );
}

function Pages() {
  const pathname = usePathname();
  const params = useSearchParams();
  return PLACES.filter((p) => p.in.includes('sidebar')).map((p) => <SideLink key={p.id} href={p.href} icon={p.icon} name={p.label} here={isHere(p, pathname, params)} of={p.id} />);
}
function ProjectLink({ id, name }: { id: string | null; name: string }) {
  return <SideLink href={projectHref(id)} icon="context" name={name} here={projectHere(id, usePathname(), useSearchParams())} of={id ?? 'general'} />;
}
function SideLink({ href, icon, name, here, of }: { href: string; icon: IconName; name: string; here: boolean; of: Place['id'] }) {
  return (
    <Go href={href} title={name.length > 22 ? name : undefined} aria-current={here ? 'page' : undefined}>
      <Icon name={icon} size={18} /><span>{name}</span><Suspense><Number of={of} /></Suspense>
    </Go>
  );
}
function Number({ of }: { of: string }) {
  const data = useSidebarData();
  const n = of === 'history' ? data?.historyCount : of === 'library' ? data?.libraryCount : of === 'general' ? data?.generalNotes : data?.projects?.find((p) => p.id === of)?.notes;
  return n ? <small>{n.toLocaleString('en')}</small> : null;
}
function Projects() {
  return useSidebarData()?.projects?.map((p) => <ProjectLink key={p.id} id={p.id} name={p.name} />);
}
function Plan() {
  const data = useSidebarData();
  return data && <span className="plan">{data.isAdmin ? 'Admin' : planLabel(data.planTier)}</span>;
}
function Name() {
  return <b>{useSidebarData()?.name || 'Account'}</b>;
}
const Bones = () => <div className="cred" role="status" aria-label="Loading credits"><div className="bone" /><div className="bone" /></div>;

function Credits() {
  const data = useSidebarData();
  const now = useNow();
  if (data?.creditsBalance === undefined) return null;
  const { creditsBalance: left, monthlyCredits: all, isAdmin, planStatus } = data;
  const share = isAdmin ? 1 : all ? Math.min(1, Math.max(0, left / all)) : 0;
  const when = now === null ? '' : resets(data.creditsResetAt ?? null, now);
  return (
    <Go className="cred" href="/dashboard/billing">
      <span className="line">
        <b>{isAdmin ? 'Unlimited credits' : <><Ticker value={left} /> {left === 1 ? 'credit' : 'credits'}</>}</b>
        {planStatus === 'past_due' ? <span className="warn">Payment didn’t go through</span> : !isAdmin && when && <span>Resets {when}</span>}
      </span>
      <span className={`meter${share <= 0.2 ? ' low' : ''}`}><i style={{ transform: `scaleX(${share})` }} /></span>
    </Go>
  );
}
