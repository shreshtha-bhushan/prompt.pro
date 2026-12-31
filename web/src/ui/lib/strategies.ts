import type { Strategy } from './types';

export const STRATEGIES: { value: Strategy; label: string; emoji: string; about: string }[] = [
  { value: 'enhance', label: 'Enhance', emoji: '🚀', about: 'Clearer, with better structure.' },
  { value: 'elaborate', label: 'Elaborate', emoji: '📝', about: 'Adds detail, steps and examples.' },
  { value: 'concise', label: 'Concise', emoji: '⚡', about: 'Says the same in fewer words.' }
];
