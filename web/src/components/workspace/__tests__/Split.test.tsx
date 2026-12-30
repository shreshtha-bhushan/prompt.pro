import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { Inspector, useInspector } from '../Inspector';
import { Shell } from '../Shell';
import { Split } from '../Split';
import { Toolbar } from '../Toolbar';
import { go } from '../test/next-navigation';

let width = 1100;
beforeEach(() => {
  go('/dashboard/library');
  width = 1100;
  vi.stubGlobal('ResizeObserver', class {
    tell: ResizeObserverCallback;
    constructor(tell: ResizeObserverCallback) { this.tell = tell; }
    observe() { this.tell([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
    unobserve() {} disconnect() {}
  });
});

function Page({ onBack = () => {} }) {
  const inspector = useInspector();
  return <>
    <Toolbar title="Library" back={onBack} actions={<button type="button" onClick={inspector.toggle}>Details</button>} />
    <Split open onBack={onBack} list={<p>the list</p>} item={<p>the item</p>} inspector={<Inspector label="What the AI gets" {...inspector} onToggle={inspector.toggle}><p>notes</p></Inspector>} />
  </>;
}
const open = async (page = <Page />) => { await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(null)}>{page}</Shell>); }); };

it('with room for it, the inspector is a pane that can be closed', async () => {
  const user = userEvent.setup();
  await open();
  expect(screen.getByRole('complementary', { name: 'What the AI gets' })).toHaveTextContent('notes');
  await user.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.queryByText('notes')).toBeNull();
});

it('without room, it waits for a press and comes as a sheet', async () => {
  width = 700;
  const user = userEvent.setup();
  await open();
  expect(screen.queryByText('notes')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.getByRole('dialog', { name: 'What the AI gets' })).toHaveTextContent('notes');
  await user.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: 'Details' })).toHaveFocus();
});

it('the way back from an item is in the toolbar', async () => {
  const back = vi.fn();
  const user = userEvent.setup();
  await open(<Page onBack={back} />);
  await user.click(screen.getByRole('button', { name: 'Back to the list' }));
  expect(back).toHaveBeenCalledOnce();
});
