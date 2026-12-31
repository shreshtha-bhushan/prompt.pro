import { useState, type ReactNode } from 'react';
import type { Filter } from '@ui/Filters';
import { Icon } from '@ui/icons';
import { arrowTo } from '@ui/roving';
import { useSheet } from '@ui/surfaces';

interface Sort<S extends string> {
  value: S;
  /** The order without a choice */
  start: S;
  options: { value: S; title: string }[];
  onPick: (value: S) => void;
}

/**
 * How a list is sorted and filtered, for a narrow window: one round button beside `children`, which opens a drawer with
 * every choice. Below it stand only the filters in use, and a press takes one away.
 */
export function Sorting<S extends string>({ sort, filters = [], children }: { sort: Sort<S>; filters?: Filter[]; children: ReactNode }) {
  const sheet = useSheet();
  const used = filters.filter((f) => f.value);
  const title = filters.length ? 'Sort and filter' : 'Sort';
  const changed = used.length > 0 || sort.value !== sort.start;
  return <>
    <div className="sorting">
      {children}
      <button type="button" className={`rd${changed ? ' on' : ''}`} title={title} aria-label={used.length ? `${title}, ${used.length} ${used.length === 1 ? 'filter' : 'filters'} on` : title}
        onClick={() => sheet.open(title, <Choices sort={sort} filters={filters} />)}><Icon name={filters.length ? 'filter' : 'updown'} size={18} /></button>
    </div>
    {used.length > 0 && <div className="used">
      {used.map(({ name, value, title: given, options, onPick }) => {
        const chosen = given ?? options.find((o) => o.value === value)?.title ?? value;
        return <button key={name} type="button" aria-label={`Remove the filter ${chosen}`} onClick={(e) => { e.currentTarget.parentElement!.previousElementSibling!.querySelector<HTMLElement>('.rd')!.focus(); onPick(''); }}><span>{chosen}</span><Icon name="x" size={14} /></button>;
      })}
    </div>}
  </>;
}

/** The list behind the drawer changes with every choice. The drawer keeps its own copy: what it was opened with stays as it was. */
function Choices<S extends string>({ sort, filters }: { sort: Sort<S>; filters: Filter[] }) {
  const sheet = useSheet();
  const [order, setOrder] = useState(sort.value);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(filters.map((f) => [f.name, f.value])));
  const sortBy = (value: S) => { setOrder(value); sort.onPick(value); };
  const filterBy = (f: Filter, value: string) => { setValues((all) => ({ ...all, [f.name]: value })); f.onPick(value); };
  const reset = () => { sortBy(sort.start); for (const f of filters) if (values[f.name]) filterBy(f, ''); };
  return <>
    <Group name="Sort" bare={!filters.length} value={order} options={sort.options} onPick={sortBy} />
    {filters.map((f) => <Group key={f.name} name={f.name} value={values[f.name]} options={[{ value: '', title: f.every }, ...f.options]} onPick={(value) => filterBy(f, value)} />)}
    <div className="two">
      <button type="button" className="ghost" disabled={order === sort.start && !Object.values(values).some(Boolean)} onClick={reset}>Reset</button>
      <button type="button" className="cta" onClick={sheet.close}>Done</button>
    </div>
  </>;
}

/** `bare`: the drawer's title says it already */
function Group<T extends string>({ name, bare, value, options, onPick }: { name: string; bare?: boolean; value: T; options: { value: T; title: string }[]; onPick: (value: T) => void }) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  return <>
    {!bare && <h3 className="lab" aria-hidden="true">{name}</h3>}
    <div className="chips" role="radiogroup" aria-label={name} onKeyDown={arrowTo('[role=radio]')}>
      {options.map((o, i) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={i === at ? 0 : -1} onClick={() => { if (o.value !== value) onPick(o.value); }}>{o.title}</button>)}
    </div>
  </>;
}
