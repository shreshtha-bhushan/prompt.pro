import { beforeEach, expect, it } from 'vitest';
import { consentCookie, readConsent, writeConsent } from '@/lib/consent';

const NAME = 'promptpro_cookie_consent';
beforeEach(() => { document.cookie = `${NAME}=; Max-Age=0; Path=/`; localStorage.clear(); });

it('has no choice until one is made, and keeps the last one', () => {
  expect(readConsent()).toBeNull();
  writeConsent('accepted');
  expect(readConsent()).toBe('accepted');
  writeConsent('declined');
  expect(readConsent()).toBe('declined');
});

it('knows the choice that an earlier version kept in this browser, and prefers the newer cookie', () => {
  localStorage.setItem(NAME, 'declined');
  expect(readConsent()).toBe('declined');
  document.cookie = `${NAME}=accepted; Path=/`;
  expect(readConsent()).toBe('accepted');
});

it('ignores a value that is neither of the two', () => {
  document.cookie = `${NAME}=maybe; Path=/`;
  localStorage.setItem(NAME, 'perhaps');
  expect(readConsent()).toBeNull();
});

it('shares the choice between promptpro.one and its subdomains, and with no other site', () => {
  const of = (address: string) => consentCookie('accepted', new URL(address));
  expect(of('https://app.promptpro.one/login')).toBe(`${NAME}=accepted; Path=/; Max-Age=31536000; SameSite=Lax; Domain=promptpro.one; Secure`);
  expect(of('https://promptpro.one/')).toContain('Domain=promptpro.one');
  expect(of('http://localhost:3000/')).toBe(`${NAME}=accepted; Path=/; Max-Age=31536000; SameSite=Lax`);
  expect(of('https://notpromptpro.one/')).not.toContain('Domain');
});
