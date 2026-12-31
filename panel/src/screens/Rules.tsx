import { useEffect, useRef } from 'react';
import { count } from '@ui/lib/format';
import { useRules, type Rule } from '../lib/rules';
import { useSoon } from '@ui/lib/hooks';
import { isLimitReached, limitOf } from '../lib/shared';
import { useStore } from '../lib/store';
import { Icon } from '@ui/icons';
import { Page, usePage, useSheet } from '@ui/surfaces';
import { Switch } from '@ui/Switch';
import { Empty, LimitSheet } from './parts';
import { CheckButton } from './CheckSheet';
import { RuleSheet } from './RuleSheet';

/** “3 rules”, or “2 of 3 rules on” when some are switched off */
const howMany = (rules: Rule[]) => {
  const on = rules.filter((rule) => rule.on).length;
  return on === rules.length ? count(on, 'rule') : `${on} of ${count(rules.length, 'rule')} on`;
};

/** The project's rules, above its notes */
export function RulesRow() {
  const { rules, on, setOn } = useRules();
  const page = usePage();
  const open = () => page.open(<Rules />);
  const row = (more: string) => <span className="tx"><b>Rules</b><small>{more}</small></span>;
  return (
    <div className="grp">
      {!rules.length ? (
        <button type="button" className="row" onClick={open}>{row('What every reply must follow')}<span className="ico"><Icon name="next" size={16} /></span></button>
      ) : (
        <div className="row note">
          <button type="button" onClick={open}>{row(`${howMany(rules)}. ${(rules.find((rule) => rule.on) ?? rules[0]).text}`)}</button>
          <Switch label="Rules" checked={on} onChange={setOn} />
        </div>
      )}
    </div>
  );
}

function One({ rule, onEdit }: { rule: Rule; onEdit: () => void }) {
  const { setRule } = useRules();
  const [on, setOn] = useSoon(rule.on);
  return (
    <div className="row note">
      <button type="button" onClick={onEdit}><span className="tx wrap long"><b>{rule.text}</b><small>{rule.how}</small></span></button>
      <Switch label={`Use “${rule.text}”`} checked={on} onChange={(to) => { setOn(to); setRule(rule.text, to); }} />
    </div>
  );
}

/** What every reply in a project must follow */
export function Rules() {
  const { project, blocks, plan } = useStore();
  const { note, rules } = useRules();
  const sheet = useSheet();
  const page = usePage();
  const made = useRef(project);
  const here = project?.id === made.current?.id;
  useEffect(() => {
    if (here) return;
    sheet.close();
    page.close();
  }, [here]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the project changes
  const add = () => (!note && isLimitReached(plan.limits, 'contextBlocks', blocks.length)
    ? sheet.open(`All ${limitOf(plan.limits, 'contextBlocks')} notes are used`, <LimitSheet kind="contextBlocks" />)
    : sheet.open('New rule', <RuleSheet />));
  return (
    <Page title="Rules" foot={here && rules.length > 0 && <CheckButton />} actions={<button type="button" className="rd bare" aria-label="New rule" onClick={add}><Icon name="plus" /></button>}>
      <h1 className="title">{made.current?.name}</h1>
      <p className="meta">Added first with this project’s notes.</p>
      {!here ? null : !rules.length ? (
        <Empty icon="ok" title="No rules yet" action="New rule" onAction={add}>Write one in your own words, such as “No more than 60 words”.</Empty>
      ) : <>
        <div className="grp" style={{ marginTop: 16 }}>
          {rules.map((rule) => (
            <One key={`${rule.at} ${rule.text}`} rule={rule} onEdit={() => sheet.open('Edit rule', <RuleSheet rule={rule} />)} />
          ))}
        </div>
        <p className="why">A rule that is off stays here, but the AI doesn’t get it. Rules are checked on this device, only when you press the button.</p>
      </>}
    </Page>
  );
}
