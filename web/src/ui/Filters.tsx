import { Icon } from './icons';
import { Menu } from './Menu';

interface Choice { value: string; title: string }
export interface Filter {
  /** Such as "Site" */
  name: string;
  /** Empty: everything */
  value: string;
  options: Choice[];
  /** What the choice of everything is called */
  every: string;
  /** For a value that is no option */
  title?: string;
  onPick: (value: string) => void;
}

/** Under the search field: how a list is sorted, and one button for each filter. A filter in use is white and says what it lets through; its cross takes it away. */
export function Filters<S extends string>({ sort, filters = [] }: { sort: { value: S; options: { value: S; title: string }[]; onPick: (value: S) => void }; filters?: Filter[] }) {
  const sorted = sort.options.find((o) => o.value === sort.value)!.title;
  return (
    <div className="fls" role="group" aria-label="Sort and filter">
      <span className="fl">
        <Menu label="Sort" trigger={<button type="button" aria-label={`Sort: ${sorted}`}><Icon name="updown" size={14} />{sorted}</button>}
          items={sort.options.map((o) => ({ key: o.value, title: o.title, checked: o.value === sort.value, onPick: () => sort.onPick(o.value) }))} />
      </span>
      {filters.map(({ name, value, options, every, title, onPick }) => {
        const chosen = value ? title ?? options.find((o) => o.value === value)?.title ?? value : '';
        return (
          <span key={name} className={`fl${value ? ' on' : ''}`}>
            <Menu label={name} trigger={<button type="button" aria-label={chosen ? `${name}: ${chosen}` : name}>{chosen || name}{!value && <Icon name="down" size={14} />}</button>}
              items={[{ value: '', title: every }, ...options].map((o, i) => ({ key: o.value || 'every', title: o.title, checked: o.value === value, line: i === 1, onPick: () => onPick(o.value) }))} />
            {value && <button type="button" className="off" aria-label={`Remove the filter ${chosen}`} title="Remove" onClick={(e) => { e.currentTarget.parentElement!.querySelector('button')!.focus(); onPick(''); }}><Icon name="x" size={14} /></button>}
          </span>
        );
      })}
    </div>
  );
}
