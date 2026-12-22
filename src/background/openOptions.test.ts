import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openTabs, resetChromeMock } from '../../test/setup';
import { MSG } from '../shared/messages';
import { getSettings, saveSettings } from '../shared/storage';
import { openOptions } from './openOptions';

const OPTIONS = 'chrome-extension://test/src/options/options.html';
type Tab = chrome.tabs.Tab;

/** A tab the user has open. */
async function tab(props: Record<string, unknown> = {}): Promise<Tab> {
  return chrome.tabs.create({ url: 'https://site.test/', active: false, ...props } as chrome.tabs.CreateProperties);
}
const optionsTabs = () => [...openTabs.values()].filter((t) => t.url?.startsWith(OPTIONS));
const contexts = (...tabs: Tab[]) => (chrome.runtime.getContexts as unknown as ReturnType<typeof vi.fn>)
  .mockResolvedValue(tabs.map((t) => ({ tabId: t.id, documentUrl: t.url })));

beforeEach(resetChromeMock);

describe('openOptions — the page opens in the tab group it was asked for from', () => {
  it('from a page (the field chip): joins its group and window, deep link intact', async () => {
    const from = await tab({ groupId: 7, windowId: 3 });
    await openOptions({ type: MSG.OPEN_OPTIONS, hash: 'queue', at: 'import-section', focus: '#urls-paste' }, from);
    const [page] = optionsTabs();
    expect(page).toMatchObject({ groupId: 7, windowId: 3 });
    expect(page.url).toBe(`${OPTIONS}#queue&at=import-section&focus=%23urls-paste`);
  });

  it('from the popup, which is no tab: the group of the tab in front', async () => {
    await tab({ groupId: 4 });
    await tab({ groupId: 7, windowId: 3, active: true });
    await openOptions({ type: MSG.OPEN_OPTIONS, hash: 'profile' }, undefined);
    expect(optionsTabs()).toMatchObject([{ groupId: 7, windowId: 3 }]);
  });

  it('never names an opener: from a queue tab it would pass for an employer’s form', async () => {
    await openOptions({ type: MSG.OPEN_OPTIONS, hash: 'profile' }, await tab({ groupId: 7 }));
    expect(optionsTabs()[0]).not.toHaveProperty('openerTabId');
  });

  it('from a tab in no group: joins none', async () => {
    await openOptions({ type: MSG.OPEN_OPTIONS, hash: 'profile' }, await tab());
    expect(optionsTabs()).toMatchObject([{ groupId: -1 }]);
    expect(chrome.tabs.group).not.toHaveBeenCalled();
  });

  it('plain Options goes to the Options tab already in the group', async () => {
    const from = await tab({ groupId: 7 });
    const there = await tab({ groupId: 7, url: OPTIONS });
    contexts(there);
    await openOptions({ type: MSG.OPEN_OPTIONS }, from);
    expect(optionsTabs()).toHaveLength(1);
    expect(chrome.tabs.update).toHaveBeenCalledWith(there.id, { active: true });
  });

  it('plain Options passes over one in another group', async () => {
    const from = await tab({ groupId: 7 });
    contexts(await tab({ groupId: 8, url: OPTIONS }));
    await openOptions({ type: MSG.OPEN_OPTIONS }, from);
    expect(chrome.tabs.update).not.toHaveBeenCalled();
    expect(optionsTabs().map((t) => t.groupId).sort()).toEqual([7, 8]);
  });

  it('plain Options from no group is the browser’s own open', async () => {
    await openOptions({ type: MSG.OPEN_OPTIONS }, await tab());
    expect(chrome.runtime.openOptionsPage).toHaveBeenCalled();
  });

  it('opens even when the browser refuses the group', async () => {
    const from = await tab({ groupId: 7 });
    (chrome.tabs.group as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('dragging'));
    await openOptions({ type: MSG.OPEN_OPTIONS, hash: 'profile' }, from);
    expect(optionsTabs()).toMatchObject([{ groupId: -1 }]);
  });

  it('with the setting off, as before', async () => {
    await saveSettings({ ...(await getSettings()), openInSameGroup: false });
    const from = await tab({ groupId: 7 });
    await openOptions({ type: MSG.OPEN_OPTIONS, hash: 'profile' }, from);
    expect(optionsTabs()).toMatchObject([{ groupId: -1 }]);
    await openOptions({ type: MSG.OPEN_OPTIONS }, from);
    expect(chrome.runtime.openOptionsPage).toHaveBeenCalled();
  });
});
