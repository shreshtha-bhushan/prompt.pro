import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { fakeChrome, signedIn } from './test/chrome';

describe('App', () => {
  it('opens on Home with four tabs', async () => {
    const c = fakeChrome({ store: signedIn() });
    render(<App />);
    await c.settle();
    expect(screen.getAllByRole('tab').map((t) => t.title)).toEqual(['Home', 'History', 'Library', 'Context']);
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Home');
  });

  it('[R] starts again from Home when the account changes, with nothing of the first one on screen', async () => {
    const user = userEvent.setup();
    const c = fakeChrome({ store: signedIn({ projects: [{ id: 'p1', name: 'Secret client' }] }) });
    render(<App />);
    await c.settle();
    await user.click(screen.getByRole('tab', { name: 'Context' }));
    expect(document.body).toHaveTextContent('Secret client');
    const theirs = signedIn({}, 'user_b');
    await c.store({ authSession: { ...theirs.authSession, user: { id: 'user_b', name: 'Bo Lind', email: 'bo@example.test' } } });
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('Home');
    expect(document.body).not.toHaveTextContent('Secret client');
    expect(document.body).not.toHaveTextContent('Asha');
  });

  it('moves nothing for a change made with the keyboard', async () => {
    const user = userEvent.setup();
    const c = fakeChrome({ store: signedIn() });
    render(<App />);
    await c.settle();
    await user.click(screen.getByRole('tab', { name: 'History' }));
    expect(document.documentElement).not.toHaveAttribute('data-keys');
    await user.keyboard('{ArrowRight}');
    expect(document.documentElement).toHaveAttribute('data-keys');
  });
});
