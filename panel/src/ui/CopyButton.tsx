// Starts from beUI copy-button (beui.dev, MIT), taken 28 December 2026
import { useEffect, useState } from 'react';
import { useToast } from './Toast';

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** Copies, says so for 1.6 seconds, and turns back into the button it was. */
export function CopyButton({ text, label = 'Copy', className = 'ghost sm' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(0);
  const toast = useToast();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return <>
    <button type="button" className={className} onClick={async () => {
      if (await copyText(text)) setCopied((n) => n + 1);
      else toast("Couldn't copy. Select the text instead.", undefined, 'bad');
    }}>{copied ? 'Copied' : label}</button>
    <span className="sr" aria-live="polite">{copied ? 'Copied' : ''}</span>
  </>;
}
