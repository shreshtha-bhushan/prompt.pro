import { useEffect, useRef } from 'react';
import { blanksIn, fillBlanks } from '../lib/shared';
import { Field } from '../ui/Form';

/** Asks for the blanks in a text, such as {{client}}, or {{topic:launch}} with its usual value. */
export function FillSheet({ text, button, onFill }: { text: string; button: string; onFill: (text: string) => void }) {
  const form = useRef<HTMLFormElement>(null);
  const blanks = blanksIn(text);
  useEffect(() => form.current!.querySelector('input')?.focus({ preventScroll: true }), []);
  return (
    <form ref={form} onSubmit={(e) => {
      e.preventDefault();
      const fields = [...e.currentTarget.querySelectorAll('input')];
      const empty = fields.find((f) => !f.value.trim());
      if (empty) { empty.value = ''; e.currentTarget.reportValidity(); return; }
      onFill(fillBlanks(text, Object.fromEntries(blanks.map((b, i) => [b.name, fields[i].value.trim()]))));
    }}>
      <div className="grp">
        {blanks.map((b) => <Field key={b.name} label={b.name[0].toUpperCase() + b.name.slice(1)} maxLength={2000} defaultValue={b.defaultValue} />)}
      </div>
      <button type="submit" className="cta wide">{button}</button>
    </form>
  );
}
