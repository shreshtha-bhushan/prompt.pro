// @vitest-environment node
/** Next.js draws the parts on its server first. There is no page there. */
import { expect, it, vi } from 'vitest';

it('every part can be drawn where there is no page', async () => {
  expect([typeof document, typeof window]).toEqual(['undefined', 'undefined']);
  vi.stubGlobal('navigator', undefined);
  const { renderToString } = await import('react-dom/server');
  const { SurfacesProvider, Page } = await import('../surfaces');
  const { ToastProvider } = await import('../Toast');
  const { useOnline } = await import('../lib/hooks');
  const parts = {
    Activity: (await import('../Activity')).Activity, Collapse: (await import('../Collapse')).Collapse, CopyButton: (await import('../CopyButton')).CopyButton, Find: (await import('../Find')).Find,
    ModeSlider: (await import('../ModeSlider')).ModeSlider, NavBar: (await import('../NavBar')).NavBar, Pick: (await import('../Pick')).Pick, PullToSync: (await import('../PullToSync')).PullToSync,
    Reveal: (await import('../Reveal')).Reveal, Row: (await import('../Row')).Row, Segments: (await import('../Segments')).Segments, LogoShader: (await import('../logo-shader')).LogoShader, StateButton: (await import('../StateButton')).StateButton,
    Status: (await import('../Status')).Status, Swap: (await import('../Swap')).Swap, SwipeRow: (await import('../SwipeRow')).SwipeRow, SwitchRow: (await import('../Switch')).SwitchRow, Ticker: (await import('../Ticker')).Ticker
  };
  await import('../fly'); await import('../logo-shader-live');
  const nothing = () => {};
  const saved = async () => null;
  const { Form, Field } = await import('../Form');
  const { MenuProvider } = await import('../Menu');
  const Online = () => (useOnline() ? 'online' : 'offline');
  const html = renderToString(
    <ToastProvider><SurfacesProvider><MenuProvider>
      <Online />
      <parts.Activity times={[1]} days={14} onDay={nothing} now={2} />
      <parts.Collapse open>text</parts.Collapse>
      <parts.CopyButton text="x" />
      <parts.Find value="" onChange={nothing} label="Search" />
      <Form button="Save" save={saved} onSaved={nothing}><Field label="Title" name="title" /></Form>
      <parts.ModeSlider value="quick" last="max" onChange={nothing} onLocked={nothing} onHint={nothing} />
      <parts.NavBar tab="home" onTab={nothing} />
      <parts.Pick choices={[{ value: 'a', label: 'A' }]} value="a" onPick={nothing} label="Tone" />
      <parts.PullToSync enabled run={async () => true} />
      <parts.Reveal text="hello there" />
      <parts.Row title="Row" />
      <parts.Segments label="View" options={[{ value: 'a', label: 'A' }]} value="a" onChange={nothing} />
      <parts.LogoShader look="home" />
      <parts.StateButton state="">Save</parts.StateButton>
      <parts.Status state="ok" />
      <parts.Swap text="now" />
      <parts.SwipeRow id="1"><button type="button">row</button></parts.SwipeRow>
      <parts.SwitchRow label="Sound" checked onChange={nothing} />
      <parts.Ticker value={12} />
      <Page title="A page">body</Page>
    </MenuProvider></SurfacesProvider></ToastProvider>
  );
  expect(html).toContain('online');
  expect(html).toContain('A page');
  // Words are there before the page's code has loaded
  for (const words of ['>Save<', '>now<', 'hello there']) expect(html).toContain(words);
});
