import { useState } from 'react';
import { howChecked, LONGEST_RULE, useRules, type Rule } from '../lib/rules';
import { useAskDelete } from '../lib/remove';
import { useStore } from '../lib/store';
import { Field, Form } from '@ui/Form';
import { Icon } from '@ui/icons';
import { useSheet } from '@ui/surfaces';
import { useToast } from '@ui/Toast';
import { useOnce } from './parts';

/** A new rule, or one to change */
export function RuleSheet({ rule }: { rule?: Rule }) {
  const { add, change, remove, restore } = useRules();
  const { project } = useStore();
  const sheet = useSheet();
  const sure = useAskDelete();
  const toast = useToast();
  const [text, setText] = useState(rule?.text ?? '');
  const undo = (deleted: Rule) => async () => {
    if (!(await restore(deleted)).ok) toast("Couldn't undo. Check your connection.", undo(deleted), 'bad');
  };
  const drop = useOnce(async () => {
    if (!(await sure('rule', rule!.text, project?.name))) return; // its yes closes the drawer
    const res = await remove(rule!);
    if (!res.ok) return toast(res.code === 'OFFLINE' ? "Couldn't delete. Check your connection and try again." : res.message ?? "Couldn't delete. Try again.", undefined, 'bad');
    toast('Rule deleted', undo(rule!));
  });
  return (
    <Form
      focus={!rule}
      button="Save rule"
      onSaved={sheet.close}
      save={async (values) => {
        const res = await (rule ? change(rule, values.rule) : add(values.rule));
        return res.ok ? null : res;
      }}
      note={<p className="why" role="status">{text.trim() ? howChecked(text) : 'Put exact words in quotes, and we can look for them.'}</p>}
      after={rule && <button type="button" className="ghost wide next red" onClick={drop}><Icon name="bin" size={18} />Delete rule</button>}
    >
      <Field label="Rule" name="rule" maxLength={LONGEST_RULE} placeholder="Never say “cheap”" defaultValue={rule?.text} onChange={(e) => setText(e.target.value)} />
    </Form>
  );
}
