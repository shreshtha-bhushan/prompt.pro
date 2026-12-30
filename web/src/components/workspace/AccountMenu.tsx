'use client';
import { useClerk } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { Suspense, type ReactElement } from 'react';
import { PLACES } from '@/lib/dashboard/places';
import { Icon } from '@/ui/icons';
import { initials } from '@/ui/lib/format';
import { Menu, type MenuItem } from '@/ui/Menu';
import { useSidebarData } from './data';

/** `rest`: also the pages that a phone's bottom bar has no room for */
export function AccountMenu({ trigger, rest }: { trigger: ReactElement<Record<string, unknown>>; rest?: boolean }) {
  const router = useRouter();
  const { signOut } = useClerk();
  const items = (): MenuItem[] => {
    const there = PLACES.filter((p) => p.in.includes('account') || (rest && !p.in.includes('phone')));
    const first = there.find((p) => p.in.includes('account'));
    return [
      ...there.map((p) => ({ key: p.id, title: p.label, icon: p.icon, line: rest && p === first, onPick: () => router.push(p.href) })),
      { key: 'out', title: 'Sign out', icon: 'leave', line: true, onPick: () => void signOut({ redirectUrl: '/' }) },
    ];
  };
  return <Menu label="Account" trigger={trigger} items={items} />;
}

function Letters() {
  const name = useSidebarData()?.name;
  return name ? initials(name) : <Icon name="person" size={18} />;
}
export const Face = () => <span className="face" aria-hidden="true"><Suspense>{<Letters />}</Suspense></span>;
