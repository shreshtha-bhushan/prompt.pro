'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { PLACES, isHere } from '@/lib/dashboard/places';
import { Toolbar } from './Toolbar';

export function Bones({ rows = 6, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="lr"><div className="tx"><div className="bone" /><div className="bone" /></div></div>)}
    </div>
  );
}

/** The page is on its way: its name is there already */
export function Waiting() {
  const pathname = usePathname();
  const params = useSearchParams();
  return <>
    <Toolbar title={PLACES.find((p) => isHere(p, pathname, params))?.label ?? 'PromptPro'} />
    <div className="page"><Bones /></div>
  </>;
}
