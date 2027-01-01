import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { fakeChrome, signedIn } from '../test/chrome';

const snapshot = (more: object) => signedIn({ entitlementSnapshot: { ...signedIn().entitlementSnapshot, ...more } });
async function open(store: object = signedIn()) {
  const user = userEvent.setup();
  const c = fakeChrome({ store });
  render(<App />);
  await c.settle();
  return { c, user };
}
/** From Credits on Home */
async function plans(store?: object) {
  const o = await open(store);
  await o.user.click(screen.getByRole('button', { name: /credits/ }));
  await o.user.click(screen.getByRole('button', { name: 'See plans' }));
  const sheet = screen.getByRole('dialog', { name: 'Plans' });
  return { ...o, sheet: within(sheet), rows: () => [...sheet.querySelectorAll('.facts .row')].map((r) => [...r.children].map((x) => x.textContent)) };
}

describe('Plans', () => {
  it.each([
    ['Free', '$0 for as long as you like', ['50', 'Quick and Advanced', '25', '15', '180 days', 'No']],
    ['Plus', '$10 a month, or $100 a year', ['500', 'Quick and Advanced', '250', '100', '180 days', 'Yes']],
    ['Ultra', '$25 a month, or $250 a year', ['2,000', 'Quick, Advanced and Max', 'Unlimited', 'Unlimited', '365 days', 'Yes']]
  ])('%s, with what it has', async (name, price, facts) => {
    const { user, sheet, rows } = await plans();
    await user.click(sheet.getByRole('radio', { name }));
    expect(sheet.getByText((_, el) => el?.className === 'price')).toHaveTextContent(price);
    expect(rows()).toEqual(['Credits a month', 'AI modes', 'Saved prompts', 'Context notes', 'History', 'Score charts'].map((what, i) => [what, facts[i]]));
    expect(sheet.getByText(/^Every plan includes/)).toHaveTextContent('Every plan includes projects, reply checking, saving from any website, finding notes and continuing in another AI, with no limit. Unused credits do not carry over to the next month.');
  });

  it('starts at the next plan, says which one is yours, and opens the checkout of the chosen one', async () => {
    const { c, user, sheet } = await plans();
    expect(sheet.getByRole('radio', { name: 'Ultra' })).toBeChecked();
    await user.click(sheet.getByRole('button', { name: 'Get Ultra' }));
    expect(c.asked('OPEN_UPGRADE')).toEqual([{ tier: 'max' }]);
    await user.click(sheet.getByRole('radio', { name: 'Plus' }));
    expect(sheet.getByRole('button', { name: 'Your plan' })).toBeDisabled();
    await user.click(sheet.getByRole('radio', { name: 'Free' }));
    await user.click(sheet.getByRole('button', { name: 'Change to Free' }));
    expect(c.asked('OPEN_BILLING')).toHaveLength(1);
  });

  it('an admin has nothing to buy', async () => {
    const { sheet } = await plans(snapshot({ tier: 'admin', isAdmin: true }));
    expect(sheet.queryByRole('button', { name: /Get|Your plan|Change/ })).toBeNull();
  });

  it('opens over what needed it, and Back returns there', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: /AI mode/ }));
    await user.click(screen.getByRole('menuitemradio', { name: /Max/ }));
    await user.click(within(screen.getByRole('dialog', { name: 'Max needs Ultra' })).getByRole('button', { name: 'See plans' }));
    expect(within(screen.getByRole('dialog', { name: 'Plans' })).getByRole('radio', { name: 'Ultra' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('dialog', { name: 'Max needs Ultra' })).toBeInTheDocument();
  });
});
