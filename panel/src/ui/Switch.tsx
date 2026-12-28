import { sound } from '../lib/sound';

/** The old popup's switch, value for value. Its parent has the role and `aria-checked`. */
export function SwitchFace() {
  return <span className="sw" aria-hidden="true"><span className="sw-b" /><span className="sw-t"><i /></span></span>;
}

/** The change first: it may be the switch for the sounds. */
const flip = (checked: boolean, onChange: (on: boolean) => void) => () => { onChange(!checked); sound.play(checked ? 'off' : 'on'); };

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={flip(checked, onChange)}>
      <SwitchFace />
    </button>
  );
}

/** A row that is a switch from edge to edge. */
export function SwitchRow({ checked, onChange, label, note }: { checked: boolean; onChange: (on: boolean) => void; label: string; note?: string }) {
  return (
    <button type="button" className="row" role="switch" aria-checked={checked} onClick={flip(checked, onChange)}>
      <span className="tx wrap"><b>{label}</b>{note && <small>{note}</small>}</span>
      <SwitchFace />
    </button>
  );
}
