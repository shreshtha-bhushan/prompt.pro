/** How lists can be sorted and filtered, on the website and in the side panel: the same choices, in the same words. */
export type UpgradeSort = 'new' | 'old' | 'jump' | 'score';
export type TextSort = 'new' | 'old' | 'name' | 'long';
export type Use = '' | 'on' | 'off';
export type Source = '' | 'me' | 'web';

export const UPGRADE_SORTS: { value: UpgradeSort; title: string }[] = [{ value: 'new', title: 'Newest' }, { value: 'old', title: 'Oldest' }, { value: 'jump', title: 'Biggest improvement' }, { value: 'score', title: 'Highest score' }];
export const DATES = [{ value: '1', title: 'Today' }, { value: '7', title: 'Last 7 days' }, { value: '30', title: 'Last 30 days' }];
export const TEXT_SORTS: { value: TextSort; title: string }[] = [{ value: 'new', title: 'Newest' }, { value: 'old', title: 'Oldest' }, { value: 'name', title: 'Name, A to Z' }, { value: 'long', title: 'Longest' }];
export const USES: { value: Use; title: string }[] = [{ value: 'on', title: 'On' }, { value: 'off', title: 'Off' }];
export const SOURCES: { value: Source; title: string }[] = [{ value: 'me', title: 'Written by you' }, { value: 'web', title: 'From a website' }];
