// Starts from beUI dropdown-menu (beui.dev, MIT), taken 27 December 2026
import { cloneElement, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { clamp } from '../lib/format';
import { byKeyboard, move } from '../lib/motion';
import { Icon, type IconName } from './icons';

export interface MenuItem {
  key: string;
  title: string;
  note?: string;
  icon?: IconName;
  emoji?: string;
  /** Said at the end of the line, such as a price */
  value?: string;
  /** Given for a choice: the line that has it shows a tick */
  checked?: boolean;
  danger?: boolean;
  /** A line above it */
  line?: boolean;
  onPick: () => void;
}
interface Options { label: string; at?: { x: number; y: number }; by?: Element | null; wide?: boolean; keys?: boolean }
interface Opened extends Options { from: HTMLElement; items: MenuItem[]; id: number }
type OpenMenu = (from: HTMLElement, items: MenuItem[], options: Options) => void;

const EDGE = 8;
const Context = createContext<{ open: OpenMenu; from: HTMLElement | null }>({ open: () => {}, from: null });
export const useMenu = () => useContext(Context).open;

/** Goes inside the panel's outermost box. Menus are drawn over everything in it. */
export function MenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<Opened | null>(null);
  const count = useRef(0);
  const open = useCallback<OpenMenu>((from, items, options) => {
    // A second press on the same button closes it
    setMenu((now) => (now?.from === from && !options.at ? null : { ...options, from, items, id: ++count.current }));
  }, []);
  const value = useMemo(() => ({ open, from: menu?.from ?? null }), [open, menu]);
  return (
    <Context value={value}>
      {children}
      {menu && <Box key={menu.id} menu={menu} onGone={() => setMenu((now) => (now?.id === menu.id ? null : now))} />}
    </Context>
  );
}

function Box({ menu: { from, items, label, at, by, wide, keys }, onGone }: { menu: Opened; onGone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  const lift = useRef(-6);
  const typed = useRef({ text: '', timer: 0 as unknown as ReturnType<typeof setTimeout> });
  const isChoice = items.some((item) => item.checked !== undefined);
  const lines = () => [...box.current!.querySelectorAll<HTMLElement>('button')];

  const shut = useCallback((still = byKeyboard()) => {
    from.focus({ preventScroll: true });
    setOpen(false);
    const leaving = still ? null : move(box.current, [{}, { opacity: 0, transform: `translateY(${lift.current / 2}px) scale(.97)` }], 110);
    if (leaving) leaving.finished.then(onGone, onGone); else onGone();
  }, [from, onGone]);

  useLayoutEffect(() => {
    const el = box.current!;
    const host = el.parentElement!.getBoundingClientRect();
    const field = (by || from).getBoundingClientRect();
    const t = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : field;
    if (wide) { el.style.width = `${field.width}px`; el.style.maxWidth = 'none'; }
    const width = el.offsetWidth;
    const full = el.offsetHeight;
    const gap = at ? 2 : 6;
    const under = host.bottom - EDGE - t.bottom - gap;
    const over = t.top - gap - host.top - EDGE;
    const down = full <= under || under >= over;
    const sum = t.left + t.right - host.left - host.right;
    const mid = !at && Math.abs(sum) < 40;
    const end = !at && sum > 0;
    const x = clamp(mid ? (t.left + t.right - width) / 2 : end ? t.right - width : t.left, host.left + EDGE, Math.max(host.left + EDGE, host.right - EDGE - width));
    const oy = down ? 0 : Math.min(full, over);
    lift.current = down ? -6 : 6;
    Object.assign(el.style, {
      left: `${x - host.left}px`,
      top: `${(down ? t.bottom + gap : t.top - gap - oy) - host.top}px`,
      maxHeight: `${Math.floor(down ? under : over)}px`,
      transformOrigin: `${clamp((mid ? (t.left + t.right) / 2 : end ? t.right : t.left) - x, 0, width)}px ${oy}px`
    });
    if (!keys) move(el, [{ opacity: 0, transform: `translateY(${lift.current}px) scale(.94)` }, { opacity: 1, transform: 'none' }], 200);
    const first = keys ? lines().find((b) => b.ariaChecked === 'true' || b.getAttribute('aria-checked') === 'true') ?? lines()[0] : el;
    first.focus({ preventScroll: true });
    // Only where it opens: the lines do not change while it is there
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) { e.preventDefault(); shut(); } };
    const resized = () => shut(true); // its place was worked out for the old size
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('resize', resized);
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('resize', resized); };
  }, [open, shut]);

  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    const all = lines();
    const i = all.indexOf(document.activeElement as HTMLElement);
    const n = all.length;
    const to = { ArrowDown: i < 0 ? 0 : (i + 1) % n, ArrowUp: i < 0 ? n - 1 : (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[to].focus(); return; }
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); shut(true); return; }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || (e.key === ' ' && !typed.current.text)) return;
    const t = typed.current;
    t.text += e.key.toLowerCase();
    clearTimeout(t.timer);
    t.timer = setTimeout(() => { t.text = ''; }, 500);
    const order = [...all.keys()].map((k) => (k + (t.text.length > 1 ? Math.max(i, 0) : i + 1)) % n);
    const hit = order.find((k) => items[k].title.toLowerCase().startsWith(t.text));
    if (hit !== undefined) { e.preventDefault(); all[hit].focus(); }
  };
  const pick = (item: MenuItem) => (e: MouseEvent) => { e.stopPropagation(); shut(e.detail === 0); item.onPick(); };

  return <>
    {open && <div className="net" />}
    <div ref={box} className="menu" role="menu" aria-label={label} tabIndex={-1} inert={!open} aria-hidden={!open || undefined} onKeyDown={key}
      onPointerMove={(e) => (e.target as Element).closest('button')?.focus({ preventScroll: true })}
      onPointerLeave={() => { if (box.current!.contains(document.activeElement)) box.current!.focus({ preventScroll: true }); }}
      onContextMenu={(e) => e.preventDefault()}>
      {items.map((item) => {
        const choice = item.checked !== undefined;
        const picture = item.emoji ? <span className="emo" aria-hidden="true">{item.emoji}</span> : item.icon && <Icon name={item.icon} size={20} />;
        return [
          item.line && <hr key={`${item.key}-line`} />,
          <button key={item.key} type="button" tabIndex={-1} className={item.danger ? 'red' : undefined} role={choice ? 'menuitemradio' : 'menuitem'} aria-checked={item.checked} onClick={pick(item)}>
            {isChoice && <span className="pk">{choice ? item.checked && <Icon name="ok" size={18} /> : picture}</span>}
            {(!isChoice || choice) && picture}
            <span className="mt"><b>{item.title}</b>{item.note && <small>{item.note}</small>}</span>
            {item.value && <span className="mh2">{item.value}</span>}
          </button>
        ];
      })}
    </div>
  </>;
}

interface MenuProps { trigger: ReactElement<Record<string, unknown>>; items: MenuItem[] | (() => MenuItem[]); label: string; wide?: boolean; /** The field it belongs to, when that is larger than the button */ by?: string }

/** Grows out of the button that opens it. Opened with the keyboard, it is there at once. */
export function Menu({ trigger, items, label, wide, by }: MenuProps) {
  const { open, from } = useContext(Context);
  const el = useRef<HTMLElement>(null);
  return cloneElement(trigger, {
    ref: el,
    'aria-haspopup': 'menu',
    'aria-expanded': from !== null && from === el.current,
    onClick: (e: MouseEvent<HTMLElement>) => open(e.currentTarget, typeof items === 'function' ? items() : items, { label, wide, by: by ? e.currentTarget.closest(by) : null, keys: e.detail === 0 })
  });
}
