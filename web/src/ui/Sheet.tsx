// Starts from beUI bottom-sheet (beui.dev, MIT), taken 28 December 2026
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { DRAWER, SPATIAL_MS, move, prefersCalm } from './lib/motion';
import { focusBack, keepTabInside } from './focus';
import { Icon } from './icons';
import { stage } from './stage';

const CLOSE_PX = 120;
const FLICK_PX_PER_S = 600;
/** Less than this is a tap that slipped, not a flick */
const SLIP_PX = 12;
const UPWARD = 0.02;
const LEAVE_MS = 200;

interface Props {
  title: string;
  open: boolean;
  onClose: () => void;
  /** Shows a way back to the sheet before this one. Escape still closes all of them. */
  onBack?: () => void;
  /** A drawer from the bottom edge, or a window in the middle, which nobody pulls */
  place?: 'bottom' | 'center';
  children: ReactNode;
}

/** A drawer. When its content changes, it glides to the new height. */
export function Sheet(props: Props) {
  const { open } = props;
  const [there, setThere] = useState(open);
  const last = useRef(props);
  if (open) last.current = props;
  if (open && !there) setThere(true);
  useEffect(() => {
    if (open || !there) return;
    const timer = setTimeout(() => setThere(false), prefersCalm() ? 0 : LEAVE_MS);
    return () => clearTimeout(timer);
  }, [open, there]);
  // While it leaves, it shows what it showed last
  return there ? <Drawer {...(open ? props : last.current)} open={open} /> : null;
}

function Drawer({ title, open, onClose, onBack, place = 'bottom', children }: Props) {
  const el = useRef<HTMLElement>(null);
  const heading = useId();
  const drag = useRef<{ id: number; y: number; at: number; last: number; v: number } | null>(null);
  const height = useRef(0);
  const opener = useRef<() => void>(undefined);

  useLayoutEffect(() => {
    if (!open) return opener.current?.();
    opener.current = focusBack();
    el.current!.focus({ preventScroll: true });
  }, [open]);

  useLayoutEffect(() => stage.moving(el.current!), [open]);

  // The next content, or the one before
  useLayoutEffect(() => {
    const sheet = el.current!;
    const was = height.current;
    height.current = sheet.offsetHeight;
    sheet.scrollTop = 0;
    if (was && was !== height.current) move(sheet, [{ height: `${was}px` }, { height: `${height.current}px` }], SPATIAL_MS, DRAWER);
  }, [title]);
  useEffect(() => {
    const watch = new ResizeObserver(() => { height.current = el.current?.offsetHeight ?? 0; });
    watch.observe(el.current!);
    return () => watch.disconnect();
  }, []);

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } else keepTabInside(e, el.current!);
  };

  const down = (e: PointerEvent) => {
    const from = e.target as Element;
    if (place === 'center' || !from.closest('.grab,.sheetbar') || from.closest('button') || e.button || drag.current) return;
    drag.current = { id: e.pointerId, y: e.clientY, at: e.timeStamp, last: e.clientY, v: 0 };
    el.current!.setPointerCapture(e.pointerId);
    el.current!.classList.add('held');
  };
  const go = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const y = e.clientY - d.y;
    const ms = e.timeStamp - d.at;
    if (ms > 0) d.v = ((e.clientY - d.last) / ms) * 1000;
    d.last = e.clientY;
    d.at = e.timeStamp;
    el.current!.style.transform = `translateY(${y > 0 ? y : y * UPWARD}px)`;
  };
  const drop = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const y = e.clientY - d.y;
    const v = e.timeStamp - d.at > 80 ? 0 : d.v; // it had come to rest
    drag.current = null;
    const sheet = el.current!;
    sheet.classList.remove('held');
    void sheet.offsetWidth; // so that it moves from where the finger left it
    sheet.style.transform = '';
    if (e.type === 'pointerup' && (y > CLOSE_PX || (y > SLIP_PX && v > FLICK_PX_PER_S))) onClose();
  };

  return <>
    <div className={`veil${open ? '' : ' gone'}`} onClick={onClose} />
    <section
      ref={el}
      className={`sheet${place === 'center' ? ' center' : ''}${open ? '' : ' gone'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={heading}
      aria-hidden={!open || undefined}
      inert={!open}
      tabIndex={-1}
      onKeyDown={keys}
      onPointerDown={down}
      onPointerMove={go}
      onPointerUp={drop}
      onPointerCancel={drop}
    >
      {place === 'bottom' && <div className="grab"><i /></div>}
      <div className="sheetbar">
        {onBack && <button type="button" className="rd bare" aria-label="Back" onClick={onBack}><Icon name="back" /></button>}
        <h2 id={heading}>{title}</h2>
        <button type="button" className="rd" aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button>
      </div>
      {children}
    </section>
  </>;
}
