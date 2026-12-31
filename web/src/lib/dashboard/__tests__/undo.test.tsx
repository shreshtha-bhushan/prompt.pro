import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/ui/Toast';
import { useUndoDelete } from '../undo';

const remove = vi.fn();
function List({ rows }: { rows: string[] }) {
  const { hidden, del } = useUndoDelete({ remove });
  return <>{rows.filter((id) => !hidden.has(id)).map((id) => <button key={id} type="button" onClick={() => del(id, 'Upgrade')}>{id}</button>)}</>;
}
const App = ({ rows = ['a', 'b'], page = true }: { rows?: string[]; page?: boolean }) => <ToastProvider>{page ? <List rows={rows} /> : <p>another page</p>}</ToastProvider>;
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
let n = 0;
let a = '';
beforeEach(() => { vi.useFakeTimers(); remove.mockReset().mockResolvedValue(true); a = `row ${++n}`; });

it('hides the row at once and sends nothing yet', async () => {
  render(<App rows={[a]} />);
  press(a);
  expect(screen.queryByText(a)).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('Upgrade deleted');
  await later(5900);
  expect(remove).not.toHaveBeenCalled();
});

it('Undo brings it back and sends nothing, ever', async () => {
  render(<App rows={[a]} />);
  press(a);
  await later(5900);
  press('Undo');
  expect(screen.getByText(a)).toBeInTheDocument();
  await later(20_000);
  expect(remove).not.toHaveBeenCalled();
});

it('without Undo exactly one delete is sent, also after another page has come', async () => {
  const { rerender } = render(<App rows={[a]} />);
  press(a);
  rerender(<App page={false} />);
  await later(20_000);
  expect(remove).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith(a);
});

it('coming back within the time, it is still hidden, and Undo still works', async () => {
  const { rerender } = render(<App rows={[a]} />);
  press(a);
  rerender(<App page={false} />);
  rerender(<App rows={[a]} />);
  expect(screen.queryByText(a)).toBeNull();
  press('Undo');
  expect(screen.getByText(a)).toBeInTheDocument();
});

it('two deletes one after the other are both sent', async () => {
  const b = `${a} too`;
  render(<App rows={[a, b]} />);
  press(a);
  await later(1000);
  press(b);
  await later(20_000);
  expect(remove.mock.calls).toEqual([[a], [b]]);
});

for (const [how, fail] of [['an answer', () => remove.mockResolvedValue(false)], ['no answer', () => remove.mockRejectedValue(new Error('offline'))]] as const) {
  it(`a failed delete (${how}) brings the row back and says so`, async () => {
    fail();
    render(<App rows={[a]} />);
    press(a);
    await later(7000);
    expect(screen.getByText(a)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Couldn’t delete it. Check your connection and try again.');
  });
}

it('a tab that closes within the time has sent nothing', async () => {
  render(<App rows={[a]} />);
  press(a);
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('beforeunload'));
  expect(remove).not.toHaveBeenCalled();
});
