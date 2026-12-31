'use client';
import { useAuth } from '@clerk/nextjs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { supabaseTokenOptions } from '@/lib/clerk-env';
import { createFreshTokenClient } from '@/lib/supabase/client';

const Context = createContext<{ db: SupabaseClient; userId: string } | null>(null);

/** Who is signed in, as the server said, and one client for all pages. It asks Clerk for a token at every request, because a token lives for a minute and a page for hours. */
export function DbProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { getToken } = useAuth();
  const latest = useRef(getToken);
  useEffect(() => { latest.current = getToken; }, [getToken]);
  // eslint-disable-next-line react-hooks/refs -- read when a request is sent, not while drawing
  const db = useMemo(() => createFreshTokenClient(() => latest.current(supabaseTokenOptions())), []);
  const value = useMemo(() => ({ db, userId }), [db, userId]);
  return <Context value={value}>{children}</Context>;
}
export function useDb() {
  const value = useContext(Context);
  if (!value) throw new Error('useDb outside DbProvider');
  return value;
}
