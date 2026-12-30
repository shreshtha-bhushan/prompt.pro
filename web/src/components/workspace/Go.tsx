'use client';
import Link from 'next/link';
import { useState, type ComponentProps } from 'react';

/** A link inside the dashboard. The page behind it is fetched when the pointer comes near, not on sight: that saves the server work. */
export function Go({ href, onPointerEnter, ...props }: ComponentProps<'a'> & { href: string }) {
  const [near, setNear] = useState(false);
  return <Link {...props} href={href} prefetch={near ? null : false} onPointerEnter={(e) => { setNear(true); onPointerEnter?.(e); }} />;
}
