/** Shapes that the parts, the panel and the dashboard have in common. */

export type Mode = 'quick' | 'advanced' | 'max';
export type Strategy = 'enhance' | 'concise' | 'elaborate';
export interface Refusal { ok: false; code: string; message?: string }
