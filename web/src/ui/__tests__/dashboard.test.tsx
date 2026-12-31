/** What the dashboard asks of the parts, and the panel does not. */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { NavBar } from '../NavBar';
import { Sheet } from '../Sheet';
import { SurfacesProvider, useSheet } from '../surfaces';
import { ToastProvider } from '../Toast';

it('a sheet in the centre closes with Escape and gives the focus back', async () => {
  const user = userEvent.setup();
  function Opener() {
    const sheet = useSheet();
    return <button type="button" onClick={() => sheet.open('Choose a tone', <button type="button">Casual</button>)}>Tone</button>;
  }
  render(<ToastProvider><SurfacesProvider sheets="center"><Opener /></SurfacesProvider></ToastProvider>);
  const opener = screen.getByRole('button', { name: 'Tone' });
  await user.click(opener);
  const sheet = screen.getByRole('dialog', { name: 'Choose a tone' });
  expect(sheet).toHaveClass('center');
  expect(sheet).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(sheet).toHaveClass('gone');
  expect(opener).toHaveFocus();
});

it('a sheet in the centre has no handle and cannot be pulled away', () => {
  const close = vi.fn();
  render(<Sheet title="Tone" open onClose={close} place="center">body</Sheet>);
  const sheet = screen.getByRole('dialog');
  expect(sheet.querySelector('.grab')).toBeNull();
  const bar = sheet.querySelector('.sheetbar')!;
  act(() => { bar.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 0 })); bar.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 300 })); });
  expect(sheet).not.toHaveClass('held');
});

const LINKS = { home: '/dashboard', history: '/dashboard/history', library: '/dashboard/library', context: '/dashboard/library?tab=context' };
it('the bar with links is a list of links, and says which page is open', () => {
  render(<NavBar tab="history" links={LINKS} />);
  const links = screen.getAllByRole('link');
  expect(links.map((a) => a.getAttribute('href'))).toEqual(Object.values(LINKS));
  expect(links.filter((a) => a.getAttribute('aria-current') === 'page')).toEqual([screen.getByRole('link', { name: 'History' })]);
  expect(screen.queryAllByRole('tab')).toEqual([]);
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
});

it('with links, a part that is gone gives the focus to the open page in the bar', () => {
  const { rerender } = render(<><NavBar tab="history" links={LINKS} /><button type="button">Opens it</button></>);
  screen.getByRole('button').focus();
  rerender(<><NavBar tab="history" links={LINKS} /><button type="button">Opens it</button><Sheet key="s" title="T" open onClose={() => {}}>x</Sheet></>);
  rerender(<><NavBar tab="history" links={LINKS} /><Sheet key="s" title="T" open={false} onClose={() => {}}>x</Sheet></>);
  expect(screen.getByRole('link', { name: 'History' })).toHaveFocus();
});

it('on a page that is not in the bar, nothing is chosen there and the pill is away', () => {
  const { container } = render(<NavBar tab={null} links={LINKS} />);
  expect(screen.getAllByRole('link').some((a) => a.hasAttribute('aria-current'))).toBe(false);
  expect(container.querySelector('.nav > i')).toHaveAttribute('hidden');
  expect(container.querySelector('.tb.on')).toBeNull();
});

it('on a page that is not in the bar, no icon is painted black', () => {
  const links = { home: '/a', history: '/b', library: '/c', context: '/d' };
  const { container, rerender } = render(<NavBar tab={null} links={links} />);
  expect(container.querySelector('.dk')).toBeNull();
  rerender(<NavBar tab="home" links={links} />);
  expect(container.querySelector('.dk')).not.toBeNull();
});
