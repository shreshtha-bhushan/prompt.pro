// Starts from beUI copy-button (beui.dev, MIT), taken 28 December 2026
import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { Status } from './Status';
import { useToast } from './Toast';

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** Copies, says so for 1.6 seconds, and turns back into the button it was. */
export function CopyButton({ text, label = 'Copy', className = 'ghost sm', icon, picture = className.includes('sm') }: { text: string; label?: string; className?: string; /** Only a picture */ icon?: boolean; /** A picture in front of the word */ picture?: boolean }) {
  const [copied, setCopied] = useState(0);
  const toast = useToast();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return <>
    <button type="button" className={className} aria-label={icon ? label : undefined} onClick={async () => {
      if (await copyText(text)) setCopied((n) => n + 1);
      else toast("Couldn't copy. Select the text instead.", undefined, 'bad');
    }}>{icon ? (copied ? <Status state="ok" size={20} /> : <Icon name="copy" />) : <>{picture && (copied ? <Status state="ok" size={16} /> : <Icon name="copy" size={16} />)}{copied ? 'Copied' : label}</>}</button>
    <span className="sr" aria-live="polite">{copied ? 'Copied' : ''}</span>
  </>;
}
