import assert from 'node:assert/strict';
import test from 'node:test';
import { clerkAppearance } from '../clerk-appearance.ts';

const looks = clerkAppearance as unknown as Record<string, { elements?: Record<string, unknown> }> & { elements?: Record<string, unknown> };

test('only sign in and sign up fill their place: account settings open in a window, which must keep its own width', () => {
  for (const name of ['rootBox', 'cardBox', 'card', 'main', 'form']) {
    assert.doesNotMatch(JSON.stringify(looks.elements?.[name] ?? {}), /"(max|min)?width"/i, name);
    assert.doesNotMatch(JSON.stringify(looks.userProfile.elements?.[name] ?? {}), /"(max|min)?width"/i, name);
  }
  for (const form of ['signIn', 'signUp']) assert.match(JSON.stringify(looks[form].elements?.rootBox), /"width":"100%"/);
});
