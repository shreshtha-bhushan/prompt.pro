export const count = (n: number, thing: string) => `${n.toLocaleString('en')} ${thing}${n === 1 ? '' : 's'}`;
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
