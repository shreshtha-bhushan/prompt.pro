import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import type { Refusal } from '../lib/chrome';
import { useLater } from '../lib/hooks';
import { sound } from '../lib/sound';
import { StateButton, useAction } from './StateButton';

export const Field = ({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="fld"><span>{label}</span><input required autoComplete="off" {...input} /></label>
);
export const TextField = ({ label, ...area }: { label: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <label className="fld"><span>{label}</span><textarea required {...area} /></label>
);

interface Props {
  button: string;
  /** Gets the trimmed values. Answers what went wrong, or nothing. */
  save: (values: Record<string, string>) => Promise<Refusal | null>;
  onSaved: () => void;
  /** Starts in the first field */
  focus?: boolean;
  /** Between the fields and the button */
  note?: ReactNode;
  after?: ReactNode;
  children: ReactNode;
}

/** A small form in a drawer. When saving fails, it says so and keeps every word. */
export function Form({ button, save, onSaved, focus, note, after, children }: Props) {
  const el = useRef<HTMLFormElement>(null);
  const [problem, setProblem] = useState('');
  const later = useLater();
  useEffect(() => { if (focus) el.current!.querySelector<HTMLElement>('input,textarea')?.focus({ preventScroll: true }); }, [focus]);
  const [state, run] = useAction(async (values: Record<string, string>) => {
    setProblem('');
    const refused = await save(values);
    if (refused) {
      setProblem(refused.code === 'OFFLINE' ? "Couldn't save. Check your connection. Your text is still here." : refused.message || "Couldn't save. Your text is still here.");
      return false;
    }
    sound.play('done');
    later(onSaved, 480); // long enough to read "Saved"
  });
  return (
    <form ref={el} onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const values: Record<string, string> = {};
      for (const [name, value] of new FormData(form)) {
        values[name] = String(value).trim();
        const field = form.elements.namedItem(name) as HTMLInputElement;
        if (values[name] || !field.required) continue;
        field.value = '';
        form.reportValidity();
        return;
      }
      void run(values);
    }}>
      <div className="grp">{children}</div>
      {note}
      {problem && <p className="why warn" role="alert">{problem}</p>}
      <StateButton type="submit" className="cta wide" state={state} words={{ busy: 'Saving', ok: 'Saved', bad: 'Try again' }}>{button}</StateButton>
      {after}
    </form>
  );
}
