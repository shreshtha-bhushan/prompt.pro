import type { Mode } from './types';

export const MODES: Record<Mode, { name: string; cost: number; emoji: string; about: string }> = {
  quick: { name: 'Quick', cost: 1, emoji: '⚡', about: 'Fast, for daily use' },
  advanced: { name: 'Advanced', cost: 5, emoji: '🚀', about: 'Slower, thinks more' },
  max: { name: 'Max', cost: 10, emoji: '👑', about: 'For your longest messages' }
};
export const MODE_KEYS = Object.keys(MODES) as Mode[];
