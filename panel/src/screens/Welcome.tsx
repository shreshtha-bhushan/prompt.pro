import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { prefersCalm } from '@ui/lib/motion';
import { saveSettings } from '../lib/settings';
import { useSignIn } from '../lib/signIn';
import { useStore } from '../lib/store';
import { focusBack, keepTabInside } from '@ui/focus';
import { Mark } from '@ui/icons';
import { LogoShader } from '@ui/logo-shader';
import { SwitchRow } from '@ui/Switch';

type View = 'choose' | 'waiting' | 'late' | 'steps';
const LEAVE_MS = 240;

/** What lies over the whole panel now, if anything: the first visit, or a sign-in that has not ended. */
export function useWelcome(): View | null {
  const { loading, account, guest, firstUse } = useStore();
  const { state } = useSignIn();
  if (loading) return null;
  if (state) return state;
  if (firstUse.welcomed) return null;
  return account || guest ? 'steps' : 'choose';
}

/** Stays a moment after `view` is gone, to fade away. */
export function Welcome({ view }: { view: View | null }) {
  const [last, setLast] = useState(view);
  if (view && view !== last) setLast(view);
  useEffect(() => {
    if (view || !last) return;
    const timer = setTimeout(() => setLast(null), prefersCalm() ? 0 : LEAVE_MS);
    return () => clearTimeout(timer);
  }, [view, last]);
  return last && <Cover view={last} open={view !== null} />;
}

function Cover({ view, open }: { view: View; open: boolean }) {
  const { guest, expired, firstUse } = useStore();
  const { start, cancel } = useSignIn();
  const el = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);

  const opener = useRef<() => void>(undefined);
  useLayoutEffect(() => {
    if (open) opener.current = focusBack();
    else opener.current?.();
  }, [open]);
  useLayoutEffect(() => { if (open) { el.current!.scrollTop = 0; el.current!.querySelector<HTMLElement>('h1')!.focus({ preventScroll: true }); } }, [view, step, open]);

  const without = async () => {
    if (view === 'late') cancel();
    if (!firstUse.welcomed) await chrome.storage.local.set({ skipLogin: true });
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && view !== 'steps' && firstUse.welcomed) { e.preventDefault(); cancel(); } else keepTabInside(e, el.current!);
  };
  return (
    <section ref={el} className={`start${open ? '' : ' gone'}`} aria-label="Welcome" inert={!open} aria-hidden={!open || undefined} onKeyDown={keys}>
      <LogoShader look="welcome" gone={view === 'steps'} />
      {view === 'steps' ? <Steps step={step} onStep={setStep} />
        : view === 'choose' ? <Say title="Better prompts, in the chat you already use" text="Works in ChatGPT, Claude, Gemini and Grok.">
          <button type="button" className="cta" onClick={start}>Sign in</button>
          <button type="button" className="ghost" onClick={() => void without()}>Use without an account</button>
        </Say>
          : view === 'waiting' ? <Say title="Finish signing in" text="We opened a new tab. This panel continues by itself when you are done.">
            <button type="button" className="ghost" onClick={cancel}>Cancel</button>
          </Say>
            : <Say title="Sign-in took too long" text={`Nothing on this device changed. Try again${expired && !guest ? '.' : ', or use PromptPro without an account.'}`}>
              <button type="button" className="cta" onClick={start}>Try again</button>
              <button type="button" className="ghost" onClick={() => void without()}>{expired && !guest ? 'Not now' : 'Use without an account'}</button>
            </Say>}
    </section>
  );
}

const Say = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => <>
  <div className="top name"><Mark size={22} />PromptPro</div>
  <div className="air" />
  <h1 tabIndex={-1}>{title}</h1>
  <p className="say">{text}</p>
  {children}
</>;

function Steps({ step, onStep }: { step: number; onStep: (step: number) => void }) {
  const { settings, firstUse, analytics } = useStore();
  const finish = () => { void chrome.storage.local.set({ firstUse: { ...firstUse, welcomed: true } }); };
  return <>
    <div className="top">
      <div className="pips" role="img" aria-label={`Step ${step + 1} of 2`}><i className={step === 0 ? 'on' : ''} /><i className={step === 1 ? 'on' : ''} /></div>
      {step === 0 && <button type="button" className="link" onClick={() => onStep(1)}>Skip</button>}
    </div>
    <div className="art step" key={step}>
      {step === 0 ? <>
        <div className="bit"><small>You type</small>market research on ev charging</div>
        <div className="bit new"><small>PromptPro suggests</small>Summarise the EV charging market in India since 2022. Cite each source and say where the data is weak.</div>
      </> : (
        <div className="grp">
          <div className="row"><span className="tx wrap"><b>AI upgrades</b><small>Your prompt goes to our servers and an AI model.</small></span></div>
          <div className="row"><span className="tx wrap"><b>History, prompts and notes</b><small>Sync to your account while you are signed in.</small></span></div>
          <SwitchRow label="Autocomplete" note="Sends text as you type. Free AI models may keep it and train on it." checked={settings.autocompleteEnabled} onChange={(on) => { void saveSettings({ autocompleteEnabled: on }); }} />
          <SwitchRow label="Usage analytics" note="Shares what you use, never your text, to improve PromptPro." checked={analytics} onChange={(on) => { void chrome.storage.local.set({ pp_analytics_opt_out: !on }); }} />
        </div>
      )}
    </div>
    <h1 tabIndex={-1}>{step === 0 ? 'Upgrade a rough prompt' : 'What leaves your device'}</h1>
    <p className="say">{step === 0 ? 'Write in the chat and press Upgrade. You see the new version before it replaces yours.' : 'Continue to agree to this. You can change it in Profile.'}</p>
    <button type="button" className="cta" onClick={step === 0 ? () => onStep(1) : finish}>{step === 0 ? 'Next' : 'Agree and continue'}</button>
  </>;
}
