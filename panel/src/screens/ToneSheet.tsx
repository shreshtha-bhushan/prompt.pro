import { useState } from 'react';
import { TONES } from '../lib/settings';
import { Pick } from '../ui/Pick';

export function ToneSheet({ tone, onPick }: { tone: string; onPick: (tone: string) => void }) {
  const [now, setNow] = useState(tone);
  return <Pick label="Tone" value={now} choices={TONES.map((name) => ({ value: name.toLowerCase(), label: name }))} onPick={(id) => { setNow(id); onPick(id); }} />;
}
