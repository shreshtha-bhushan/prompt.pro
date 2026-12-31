import { vi } from 'vitest';

export const signOut = vi.fn(async () => {});
export const openUserProfile = vi.fn();
/** Who is signed in, for the server */
export const who = { userId: 'u1' };
export const auth = async () => who;
const getToken = async () => 'token';
export const useAuth = () => ({ isLoaded: true, isSignedIn: true, userId: 'u1', getToken });
export const useClerk = () => ({ signOut, openUserProfile });
