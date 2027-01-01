import { beforeEach, expect, it, vi } from 'vitest';

/** Stands in for posthog-js: nothing is sent. `id` is who the browser was when the page opened. */
const ph = vi.hoisted(() => {
  const state = { id: 'anon-1', out: false };
  return {
    state,
    init: vi.fn(), capture: vi.fn(), identify: vi.fn((id: string) => { state.id = id; }), reset: vi.fn(() => { state.id = 'anon-2'; }),
    get_distinct_id: () => state.id, has_opted_out_capturing: () => state.out,
    opt_in_capturing: vi.fn(() => { state.out = false; }), opt_out_capturing: vi.fn(() => { state.out = true; }),
  };
});
vi.mock('posthog-js', () => ({ default: ph }));

const NAME = 'promptpro_cookie_consent';
const open = async () => { vi.resetModules(); return import('@/lib/posthog'); };
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'test-only');
  vi.clearAllMocks();
  vi.stubGlobal('requestIdleCallback', (work: () => void) => setTimeout(work)); // the shared set-up never calls it
  Object.assign(ph.state, { id: 'anon-1', out: false });
  document.cookie = `${NAME}=; Max-Age=0; Path=/`;
  localStorage.clear();
});

it('loads nothing and keeps nothing before Accept, then counts the page that is open', async () => {
  const { identifyUser, optInCapturing, trackEvent, trackPageview } = await open();
  trackPageview('http://localhost/login', '/login');
  trackEvent('note_created');
  identifyUser('user_1', { role: 'user' });
  await new Promise((r) => { setTimeout(r, 600); });
  expect(ph.init).not.toHaveBeenCalled();
  document.cookie = `${NAME}=accepted; Path=/`;
  optInCapturing();
  await vi.waitFor(() => expect(ph.capture).toHaveBeenCalledTimes(1), { timeout: 10_000 });
  expect(ph.capture.mock.calls[0][0]).toBe('$pageview');
  expect(ph.identify).toHaveBeenCalledWith('user_1', { role: 'user' });
  expect(ph.identify.mock.invocationCallOrder[0]).toBeLessThan(ph.capture.mock.invocationCallOrder[0]);
});

it('starts again after an earlier Decline', async () => {
  document.cookie = `${NAME}=accepted; Path=/`;
  ph.state.out = true;
  const { trackEvent } = await open();
  trackEvent('note_created');
  await vi.waitFor(() => expect(ph.capture).toHaveBeenCalledTimes(1), { timeout: 10_000 });
  expect(ph.opt_in_capturing).toHaveBeenCalledWith({ captureEventName: false });
});

it('keeps a visitor without an account the same person, and forgets an account after signing out', async () => {
  document.cookie = `${NAME}=accepted; Path=/`;
  const { identifyUser, resetUser, trackEvent } = await open();
  resetUser();
  trackEvent('a');
  await vi.waitFor(() => expect(ph.capture).toHaveBeenCalledTimes(1), { timeout: 10_000 });
  expect(ph.reset).not.toHaveBeenCalled();
  identifyUser('user_1');
  resetUser();
  expect(ph.reset).toHaveBeenCalledTimes(1);
});

it('hides all text and attributes, and takes the query off addresses', async () => {
  document.cookie = `${NAME}=accepted; Path=/`;
  const { trackEvent } = await open();
  trackEvent('a');
  await vi.waitFor(() => expect(ph.init).toHaveBeenCalled(), { timeout: 10_000 });
  const config = ph.init.mock.calls[0][1];
  expect(config).toMatchObject({ api_host: '/ingest', advanced_disable_feature_flags: true, mask_all_text: true, mask_all_element_attributes: true, session_recording: { maskAllInputs: true, maskTextSelector: '*' } });
  const mask = config.session_recording.maskAttributeFn;
  expect(mask('aria-label', 'In Acme website')).toBe('***');
  expect(mask('class', 'pn list')).toBe('pn list');
  expect(config.session_recording.maskCapturedNetworkRequestFn({ name: 'https://x.co/a?token=1' })).toEqual({ name: 'https://x.co/a' });
  const sent = config.before_send({ event: '$pageview', properties: { $current_url: 'https://app.promptpro.one/extension-linked?token=secret#t', $referrer: 'https://www.google.com/search?q=private' }, $set_once: { $initial_current_url: 'https://promptpro.one/?utm_source=reddit&x=1' } });
  expect(sent).toEqual({ event: '$pageview', properties: { $current_url: 'https://app.promptpro.one/extension-linked', $referrer: 'https://www.google.com/search' }, $set_once: { $initial_current_url: 'https://promptpro.one/?utm_source=reddit' } });
  expect(config.before_send(null)).toBeNull();
});
