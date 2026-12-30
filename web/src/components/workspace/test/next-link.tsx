import type { ComponentProps } from 'react';
import { router } from './next-navigation';

export default function Link({ href, prefetch: _, ...props }: ComponentProps<'a'> & { href: string; prefetch?: unknown }) {
  return <a {...props} href={href} onClick={(e) => { props.onClick?.(e); if (!e.defaultPrevented) { e.preventDefault(); router.push(href); } }} />;
}
