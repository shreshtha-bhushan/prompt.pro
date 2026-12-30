import { createContext, useContext, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import type { Tab } from '../ui/NavBar';
import type { Mode, Strategy } from './chrome';
import type { PlanId } from './plans';

export interface UpgradeChoices { strategy: Strategy; tone: string; mode: Mode; basic: boolean }

/** Ways to another part of the panel */
export interface Go {
  tab: (tab: Tab) => void;
  /** History with only one day */
  day: (day: number) => void;
  upgrade: (choices: UpgradeChoices) => void;
  signIn: () => void;
  plans: (need?: PlanId) => void;
}
const Context = createContext<Go | null>(null);
const Target = createContext<RefObject<Go | null>>({ current: null });

/** Goes around the drawers and pages too. What the ways lead to is given further in, by `useWays`. */
export function GoProvider({ children }: { children: ReactNode }) {
  const real = useRef<Go>(null);
  const go = useMemo<Go>(() => ({
    tab: (tab) => real.current?.tab(tab),
    day: (day) => real.current?.day(day),
    upgrade: (choices) => real.current?.upgrade(choices),
    signIn: () => real.current?.signIn(),
    plans: (need) => real.current?.plans(need)
  }), []);
  return <Target value={real}><Context value={go}>{children}</Context></Target>;
}
export function useWays(ways: Go) {
  const real = useContext(Target);
  useLayoutEffect(() => { real.current = ways; });
}
export function useGo(): Go {
  const go = useContext(Context);
  if (!go) throw new Error('useGo outside GoProvider');
  return go;
}
