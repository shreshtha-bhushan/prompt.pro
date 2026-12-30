import { vi } from 'vitest';

/** Tests set who is signed in */
export const who = { userId: 'u1' as string | null };
export const signOut = vi.fn(async () => {});
export const openUserProfile = vi.fn();
const getToken = async () => 'token';
export const useAuth = () => ({ isLoaded: true, isSignedIn: Boolean(who.userId), userId: who.userId, getToken });
export const useClerk = () => ({ signOut, openUserProfile });
