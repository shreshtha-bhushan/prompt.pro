/** Every decoration replaced by nothing. The panel must do its whole job without it. */
import { vi } from 'vitest';

vi.mock('../ui/Star', () => ({ Star: () => null }));
vi.mock('../ui/fly', () => ({ flyStar: () => Promise.resolve() }));
vi.mock('../ui/Swap', () => ({ Swap: ({ text }: { text: string }) => text }));
vi.mock('../ui/Ticker', () => ({ Ticker: ({ value }: { value: number }) => value.toLocaleString('en') }));
vi.mock('../ui/Reveal', () => ({ Reveal: ({ text }: { text: string }) => text }));
vi.mock('../ui/stage', () => ({ stage: { run: (_level: string, start: () => Animation | null) => { start()?.finish(); }, moving: () => {} } }));
vi.mock('../lib/sound', () => ({ sound: { on: false, play: () => {} } }));
