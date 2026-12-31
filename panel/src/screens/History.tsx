import { useRef, useState } from 'react';
import { SITES, useChat } from '../lib/chat';
import { ask, type Upgraded } from '../lib/chrome';
import { arrangeUpgrades } from '../lib/arrange';
import { DATES, UPGRADE_SORTS, type UpgradeSort } from '@ui/lib/arrange';
import { ago, count, daysBetween, groupOf, midnight, shortDate, timeOf } from '@ui/lib/format';
import { useAskDelete, useDelete } from '../lib/remove';
import { useStore } from '../lib/store';
import { useInsert } from '../lib/write';
import { copyText } from '@ui/CopyButton';
import { Find } from '@ui/Find';
import { Icon } from '@ui/icons';
import { Menu, useMenu } from '@ui/Menu';
import { PullToSync } from '@ui/PullToSync';
import { StateButton, useAction } from '@ui/StateButton';
import { usePage, useSheet } from '@ui/surfaces';
import { SwipeRow } from '@ui/SwipeRow';
import { useToast } from '@ui/Toast';
import { Bones, Empty, syncAccount, Tell } from './parts';
import { Sorting } from './Sorting';
import { headline, Result, siteName, strategyName } from './Result';

/** The account sends its newest 50 upgrades. The rest is in the dashboard. */
const NEWEST = 50;

/** With `day`, from the calendar in Profile, only the upgrades of that day */
export function History({ day, everyDay }: { day: number | null; everyDay: () => void }) {
  const { loading, account, expired, history } = useStore();
  const sheet = useSheet();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const find = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState<UpgradeSort>('new');
  const [chosen, choose] = useState({ site: '', strategy: '', days: '' });
  const word = search.trim().toLowerCase();
  const filtered = !!(day || chosen.site || chosen.strategy || chosen.days);
  const clearFilters = () => { setSearch(''); choose({ site: '', strategy: '', days: '' }); if (day) everyDay(); find.current!.focus(); };
  const list = arrangeUpgrades(history, { sort, ...chosen }).filter((h) => (!day || midnight(h.timestamp) === day) && `${h.originalText ?? ''}\n${h.text}\n${siteName(h.site)}`.toLowerCase().includes(word));
  // Only what is in the list can be chosen, and what is chosen already
  const choices = (of: 'site' | 'strategy', name: (value?: string) => string) => [...new Set([...history.map((h) => h[of]), chosen[of]])].filter((v): v is string => !!v && !!name(v)).map((value) => ({ value, title: name(value) })).sort((a, b) => a.title.localeCompare(b.title));
  const sites = choices('site', siteName);
  const strategies = choices('strategy', strategyName);
  const groups: { name: string; items: Upgraded[] }[] = [];
  for (const h of list) {
    const name = sort === 'jump' || sort === 'score' ? UPGRADE_SORTS.find((s) => s.value === sort)!.title : groupOf(h.timestamp);
    if (groups.at(-1)?.name !== name) groups.push({ name, items: [] });
    groups.at(-1)!.items.push(h);
  }
  const canSync = !!account && !expired;
  return <>
    <PullToSync enabled={canSync} run={syncAccount} />
    <div className="big">
      <h1>History</h1>
      {!loading && history.length > 0 && <Menu label="History options" trigger={<button type="button" className="rd" aria-label="History options"><Icon name="more" /></button>} items={[
        ...(canSync ? [{ key: 'sync', title: 'Sync now', icon: 'again' as const, onPick: async () => ((await syncAccount()) ? toast('Up to date') : toast("Couldn't sync. Check your connection.", undefined, 'bad')) }] : []),
        { key: 'clear', title: 'Clear history', icon: 'bin', danger: true, onPick: () => sheet.open('Clear all history?', <Clear />) }
      ]} />}
    </div>
    {loading ? <Bones rows={4} /> : !history.length ? (
      <Empty icon="history" title="No upgrades yet">Prompts you upgrade in a chat are kept here.</Empty>
    ) : <>
      <Sorting sort={{ value: sort, start: 'new', options: UPGRADE_SORTS, onPick: setSort }} filters={[
        ...(sites.length > 1 ? [{ name: 'Site', value: chosen.site, every: 'Every site', options: sites, onPick: (site: string) => choose((all) => ({ ...all, site })) }] : []),
        ...(strategies.length > 1 ? [{ name: 'Strategy', value: chosen.strategy, every: 'Every strategy', options: strategies, onPick: (strategy: string) => choose((all) => ({ ...all, strategy })) }] : []),
        { name: 'Date', value: day ? 'day' : chosen.days, title: day ? shortDate(day) : undefined, every: 'Any time', options: DATES, onPick: (days) => { choose((all) => ({ ...all, days })); if (day) everyDay(); } }
      ]}><Find ref={find} label="Search history" value={search} onChange={setSearch} /></Sorting>
      {!list.length && day && !word && !chosen.site && !chosen.strategy ? (
        <Empty icon="history" title="No upgrades left">What you upgraded on {shortDate(day)} has been deleted.</Empty>
      ) : !list.length && filtered ? (
        <Empty icon="find" title="No matches" action="Clear" onAction={clearFilters}>Try other words, or clear the filters.</Empty>
      ) : !list.length ? (
        <Empty icon="find" title="No matches" action="Clear search" onAction={() => { setSearch(''); find.current!.focus(); }}>Nothing in your history has “{search.trim()}”.</Empty>
      ) : <>
        <Tell />
        {groups.map(({ name, items }) => (
          <section key={name} aria-label={name}>
            <h2 className="day">{name}</h2>
            <div className="grp">{items.map((h) => <Entry key={h.id} item={h} />)}</div>
          </section>
        ))}
        {!word && !day && account && history.length >= NEWEST && <button type="button" className="ghost wide older" onClick={() => { void ask('OPEN_HISTORY'); }}>See older upgrades</button>}
      </>}
    </>}
  </>;
}

function Entry({ item }: { item: Upgraded }) {
  const { site } = useChat();
  const page = usePage();
  const menu = useMenu();
  const toast = useToast();
  const del = useDelete();
  const sure = useAskDelete();
  const { ready, insert } = useInsert();
  const title = headline(item);
  const open = () => page.open(<Result item={item} />);
  const put = () => insert(item.text);
  const copy = async () => { if (await copyText(item.text)) toast('Copied'); else toast("Couldn't copy. Open it and select the text.", undefined, 'bad'); };
  const scored = item.score !== undefined && item.scoreBefore !== undefined;
  // "Yesterday" is above it already
  const when = daysBetween(item.timestamp, Date.now()) === 1 ? timeOf(item.timestamp) : ago(item.timestamp);
  return (
    <SwipeRow id={item.id} left={ready ? { label: 'Insert', run: put } : undefined} right={{ label: 'Delete', ask: () => sure('upgrade', title), run: () => del('upgrade', [{ id: item.id, title, text: item.text }], 'Deleted from history') }}
      onMenu={(from, at, keys, remove) => menu(from, [
        { key: 'open', title: 'Open', icon: 'next', onPick: open },
        ...(ready ? [{ key: 'insert', title: `Insert in ${SITES[site!]}`, icon: 'out' as const, onPick: put }] : []),
        { key: 'copy', title: 'Copy', icon: 'copy', onPick: copy },
        { key: 'delete', title: 'Delete', icon: 'bin', danger: true, line: true, onPick: remove }
      ], { label: 'Actions', at, keys })}>
      <button type="button" className="row" onClick={open}>
        <span className="tx"><b>{title}</b><small>{[siteName(item.site), when].filter(Boolean).join(' · ')}</small></span>
        {scored && <span className="score" role="img" aria-label={`Score ${item.scoreBefore} before, ${item.score} after`}>{item.scoreBefore}<Icon name="next" size={11} /><b>{item.score}</b></span>}
      </button>
    </SwipeRow>
  );
}

function Clear() {
  const { history, account } = useStore();
  const sheet = useSheet();
  const toast = useToast();
  const [state, clear] = useAction(async () => {
    const res = await ask('CLEAR_ALL_HISTORY', { forAccount: account?.id ?? null });
    if (!res.ok) { toast("Couldn't clear your history. Check your connection and try again.", undefined, 'bad'); return false; }
    sheet.close();
    toast('History cleared');
  });
  // It stays as it was asked while the list empties behind it
  const [total] = useState(history.length);
  return <>
    <p className="soft">This deletes {count(total, 'upgrade')} from this device{account ? ' and your account' : ''}. You can’t undo it. Saved prompts stay.</p>
    <StateButton className="cta wide" state={state} words={{ busy: 'Clearing', ok: 'Cleared', bad: 'Try again' }} onClick={clear}>Clear history</StateButton>
    <button type="button" className="ghost wide next" onClick={sheet.close}>Keep history</button>
  </>;
}
