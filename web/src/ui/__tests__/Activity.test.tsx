import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Activity } from '../Activity';

/** Friday 25 December 2026, noon here */
const NOW = new Date(2026, 11, 25, 12).getTime();
const at = (month: number, day: number, hour = 12, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime();
const show = (times: number[], onDay = vi.fn(), days = 365) => { render(<Activity times={times} days={days} onDay={onDay} now={NOW} />); return onDay; };
const days = () => within(screen.getByRole('group')).getAllByRole('button').map((b) => b.getAttribute('aria-label'));

describe('Activity', () => {
  it('counts the days of the clock here, not of the server', () => {
    // One minute before and after midnight here
    show([at(12, 24, 0, 1), at(12, 23, 23, 59), at(12, 23, 1)]);
    expect(days()).toEqual(['Wednesday 23 December, 2 upgrades', 'Thursday 24 December, 1 upgrade']);
    expect(screen.getByRole('region', { name: 'Activity' })).toHaveTextContent('3 upgrades in 13 weeks');
  });

  it('shows whole weeks, from Monday, and leaves out what is older', () => {
    show([at(12, 25), at(9, 28), at(9, 27)]);
    const cells = screen.getByRole('group').children;
    expect(cells).toHaveLength(91);
    expect(cells[0]).toHaveAccessibleName('Monday 28 September, 1 upgrade');
    expect(cells[88]).toHaveAccessibleName('Friday 25 December, 1 upgrade');
    expect(screen.getByRole('region')).toHaveTextContent('2 upgrades');
  });

  it('keeps 91 days when the clocks change in between', () => {
    show([at(10, 25), at(10, 26), at(11, 1), at(11, 2)]);
    expect(days()).toEqual(['Sunday 25 October, 1 upgrade', 'Monday 26 October, 1 upgrade', 'Sunday 1 November, 1 upgrade', 'Monday 2 November, 1 upgrade']);
  });

  it('shows nothing without upgrades in that time', () => {
    show([at(1, 1)]);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('one stop for Tab, and arrow keys between the days that have upgrades', async () => {
    const user = userEvent.setup();
    const onDay = show([at(12, 1), at(12, 5), at(12, 20)]);
    await user.tab();
    expect(document.activeElement).toHaveAccessibleName('Sunday 20 December, 1 upgrade'); // the newest
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toHaveAccessibleName('Saturday 5 December, 1 upgrade');
    await user.keyboard('{Home}{ArrowUp}');
    expect(document.activeElement).toHaveAccessibleName('Tuesday 1 December, 1 upgrade');
    await user.keyboard('{End}{ArrowRight}');
    expect(document.activeElement).toHaveAccessibleName('Sunday 20 December, 1 upgrade');
    expect(onDay).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onDay).toHaveBeenCalledWith(at(12, 20, 0), 1);
  });

  it('says which day is under the pointer', async () => {
    const user = userEvent.setup();
    show([at(12, 1)]);
    expect(screen.getByText('Press a day to open it')).toBeInTheDocument();
    await user.hover(screen.getByRole('button'));
    expect(screen.getByText('Tue 1 Dec, 1 upgrade')).toBeInTheDocument();
    await user.unhover(screen.getByRole('button'));
    expect(screen.getByText('Press a day to open it')).toBeInTheDocument();
  });

  it('on Plus, whose 90 days are 13 weeks but for one day, says so in weeks', () => {
    show([at(12, 25)], undefined, 90);
    expect(screen.getByRole('region')).toHaveTextContent('1 upgrade in 13 weeks');
  });

  it('on Free, only the 30 days that the plan keeps', () => {
    show([at(12, 25), at(11, 26), at(11, 25)], undefined, 30);
    expect(days()).toEqual(['Thursday 26 November, 1 upgrade', 'Friday 25 December, 1 upgrade']);
    expect(screen.getByRole('region')).toHaveTextContent('2 upgrades in 30 days');
    expect(screen.getByText('Your plan keeps 30 days')).toBeInTheDocument();
  });

  it('says that there are more than the server sends', () => {
    show(Array.from({ length: 1000 }, () => at(12, 1)));
    expect(screen.getByRole('region')).toHaveTextContent('1,000+ upgrades');
  });
});
