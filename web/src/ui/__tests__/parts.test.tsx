import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NavBar, type Tab } from '../NavBar';
import { Segments } from '../Segments';
import { Sheet } from '../Sheet';
import { Switch } from '../Switch';
import { ToastProvider, useToast } from '../Toast';
import { CopyButton } from '../CopyButton';

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function OneSheet({ onBack }: { onBack?: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)}>Tone</button>
    <Sheet title="Tone" open={open} onClose={() => setOpen(false)} onBack={onBack}>
      <button>Casual</button>
      <button>Formal</button>
    </Sheet>
  </>;
}

describe('Sheet', () => {
  const opened = async (onBack?: () => void) => {
    const user = userEvent.setup();
    render(<OneSheet onBack={onBack} />);
    await user.click(screen.getByText('Tone', { selector: 'button' }));
    return { user, dialog: screen.getByRole('dialog', { name: 'Tone' }) };
  };
  const isClosed = () => expect(screen.queryByRole('dialog')).toBeNull();

  it('opens with the focus inside', async () => {
    const { dialog } = await opened();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('closes with Escape, the cross and the veil, and gives the focus back', async () => {
    const { user } = await opened();
    const opener = screen.getByText('Tone', { selector: 'button' });
    await user.keyboard('{Escape}');
    isClosed();
    expect(opener).toHaveFocus();
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    isClosed();
    await user.click(opener);
    await user.click(document.querySelector('.veil')!);
    isClosed();
    expect(opener).toHaveFocus();
  });

  it('keeps Tab inside', async () => {
    const { user } = await opened();
    screen.getByText('Formal').focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByText('Formal')).toHaveFocus();
  });

  it('has a way back only when asked, and Escape still closes all of it', async () => {
    const back = vi.fn();
    const { user } = await opened(back);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalledOnce();
    await user.keyboard('{Escape}');
    expect(back).toHaveBeenCalledOnce();
    isClosed();
  });

  it('is dragged down to close: 120 px, or a quick flick of more than 12', async () => {
    const drag = (dy: number, ms: number) => {
      const grab = document.querySelector('.grab')!;
      const at = (type: string, clientY: number, timeStamp: number) => {
        const e = new MouseEvent(type, { bubbles: true, clientY, button: 0 });
        Object.defineProperties(e, { pointerId: { value: 1 }, timeStamp: { value: timeStamp } });
        fireEvent(grab, e);
      };
      at('pointerdown', 0, 1000);
      at('pointermove', dy / 2, 1000 + ms / 2);
      at('pointermove', dy, 1000 + ms);
      at('pointerup', dy, 1000 + ms);
    };
    await opened();
    drag(100, 1000);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    drag(8, 5);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    drag(130, 1000);
    isClosed();
    fireEvent.click(screen.getByText('Tone', { selector: 'button' }));
    drag(40, 40);
    isClosed();
  });
});

describe('NavBar', () => {
  function Bar() {
    const [tab, setTab] = useState<Tab>('home');
    return <NavBar tab={tab} onTab={setTab} />;
  }

  it('moves with the arrow keys, round the ends', async () => {
    const user = userEvent.setup();
    render(<Bar />);
    screen.getByRole('tab', { name: 'Home' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus();
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('History');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('Context');
  });

  it('opens only the chosen icon into its name, and only that one is in the tab order', async () => {
    const user = userEvent.setup();
    render(<Bar />);
    await user.click(screen.getByRole('tab', { name: 'Library' }));
    const tabs = screen.getAllByRole('tab');
    expect(tabs.filter((t) => t.classList.contains('on')).map((t) => t.title)).toEqual(['Library']);
    expect(tabs.filter((t) => t.tabIndex === 0)).toHaveLength(1);
  });
});

describe('Switch', () => {
  it('has its role and its label, and Space changes it', async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    render(<Switch checked={false} onChange={change} label="Brand tone" />);
    const it = screen.getByRole('switch', { name: 'Brand tone' });
    expect(it).not.toBeChecked();
    it.focus();
    await user.keyboard(' ');
    expect(change).toHaveBeenCalledWith(true);
  });
});

describe('Segments', () => {
  it('is a group of choices that the arrow keys move through', async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    render(<Segments label="Plan" value="b" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]} onChange={change} />);
    screen.getByRole('radio', { name: 'B' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(change).toHaveBeenLastCalledWith('c');
  });
});

describe('useToast', () => {
  function Page({ undo }: { undo?: () => void }) {
    const toast = useToast();
    return <button onClick={() => toast('Note deleted', undo)}>Delete</button>;
  }

  it('says what happened and offers Undo for 6 seconds', async () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    render(<ToastProvider><Page undo={undo} /></ToastProvider>);
    fireEvent.click(screen.getByText('Delete'));
    expect(screen.getByRole('status')).toHaveTextContent('Note deleted');
    fireEvent.click(screen.getByText('Undo'));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByText('Undo')).toBeNull();
    fireEvent.click(screen.getByText('Delete'));
    await pass(5900);
    expect(screen.getByText('Undo')).toBeInTheDocument();
    await pass(200);
    expect(screen.queryByText('Undo')).toBeNull();
    vi.useRealTimers();
  });

  it('leaves by itself also under a resting mouse or with the focus on Undo: after that Undo would be too late', async () => {
    vi.useFakeTimers();
    render(<ToastProvider><Page undo={() => {}} /></ToastProvider>);
    fireEvent.click(screen.getByText('Delete'));
    fireEvent.pointerEnter(screen.getByRole('status'));
    act(() => screen.getByText('Undo').focus());
    await pass(6100);
    expect(screen.queryByText('Undo')).toBeNull();
    vi.useRealTimers();
  });
});

describe('the focus after a toast', () => {
  function List() {
    const say = useToast();
    const [there, setThere] = useState(true);
    return <>
      <button role="tab" aria-selected="true">History</button>
      {there && <button onClick={() => say('Deleted', () => {})}>Delete</button>}
      <button onClick={() => setThere(false)}>Take away</button>
      <button onClick={() => say('Copied')}>Copy</button>
    </>;
  }
  const open = async () => {
    const user = userEvent.setup();
    render(<ToastProvider><nav className="nav"><List /></nav></ToastProvider>);
    await user.click(screen.getByText('Delete'));
    act(() => screen.getByText('Undo').focus());
    return user;
  };

  it('goes back to where it was when Undo is pressed', async () => {
    const user = await open();
    await user.keyboard('{Enter}');
    expect(screen.getByText('Delete')).toHaveFocus();
  });

  it('goes to the open tab when that is gone', async () => {
    const user = await open();
    act(() => fireEvent.click(screen.getByText('Take away')));
    await user.keyboard('{Enter}');
    expect(screen.getByRole('tab')).toHaveFocus();
  });

  it('is not lost when other words take the place of Undo', async () => {
    await open();
    act(() => fireEvent.click(screen.getByText('Copy')));
    expect(screen.queryByText('Undo')).toBeNull();
    expect(screen.getByText('Delete')).toHaveFocus();
  });
});

describe('CopyButton', () => {
  it('copies, says so, and turns back', async () => {
    vi.useFakeTimers();
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText: write } });
    render(<ToastProvider><CopyButton text="hello" label="Copy" /></ToastProvider>);
    fireEvent.click(screen.getByRole('button'));
    await pass(10);
    expect(write).toHaveBeenCalledWith('hello');
    expect(screen.getByRole('button')).toHaveTextContent('Copied');
    await pass(1600);
    expect(screen.getByRole('button')).toHaveTextContent(/^Copy$/);
    vi.useRealTimers();
  });
});
