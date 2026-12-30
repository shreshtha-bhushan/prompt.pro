import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useEdits } from '../edits';

const draft = (content: string) => ({ title: 'T', content, base: 'old' });
beforeEach(() => sessionStorage.clear());

it('keeps unsaved words over a reload, for each kind and item', () => {
  const { result } = renderHook(() => useEdits('u1', 'note'));
  act(() => result.current.set('1', draft('mine')));
  expect(result.current.get('1')).toEqual(draft('mine'));
  const again = renderHook(() => useEdits('u1', 'note'));
  expect(again.result.current.get('1')).toEqual(draft('mine'));
  expect(again.result.current.get('2')).toBeNull();
  expect(renderHook(() => useEdits('u1', 'prompt')).result.current.get('1')).toBeNull();
});
it('shows nobody else’s words', () => {
  const mine = renderHook(() => useEdits('u1', 'note'));
  act(() => mine.result.current.set('1', draft('secret')));
  expect(renderHook(() => useEdits('u2', 'note')).result.current.get('1')).toBeNull();
});
it('tells every part that shows them, and clears', () => {
  const list = renderHook(() => useEdits('u1', 'note'));
  const editor = renderHook(() => useEdits('u1', 'note'));
  act(() => editor.result.current.set('1', draft('a')));
  expect(list.result.current.get('1')?.content).toBe('a');
  act(() => editor.result.current.clear('1'));
  expect(list.result.current.get('1')).toBeNull();
  expect(sessionStorage.length).toBe(0);
});
it('works while the page is open where the browser keeps nothing', () => {
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  const { result } = renderHook(() => useEdits('u9', 'note'));
  act(() => result.current.set('1', draft('mine')));
  expect(result.current.get('1')?.content).toBe('mine');
  act(() => result.current.clear('1'));
  expect(result.current.get('1')).toBeNull();
  blocked.mockRestore();
});
