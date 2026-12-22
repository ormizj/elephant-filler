/**
 * Opening the Options page, from the popup or from a page's field menu, in the tab
 * group it was asked for from (`tabGroup.ts`).
 */

import type { Message, MSG } from '../shared/messages';
import { getSettings } from '../shared/storage';
import { groupToOpenIn, joinGroup, liveGroup } from './tabGroup';

type OpenOptions = Extract<Message, { type: typeof MSG.OPEN_OPTIONS }>;

const PAGE = 'src/options/options.html';

/** The deep link's hash. `at`/`focus` are additions to whichever tab was named, so they follow it. */
function hashOf(msg: OpenOptions): string {
  const parts: string[] = [];
  if (msg.hash) parts.push(msg.hash);
  if (msg.at) parts.push(`at=${encodeURIComponent(msg.at)}`);
  if (msg.focus) parts.push(`focus=${encodeURIComponent(msg.focus)}`);
  return parts.length ? `#${parts.join('&')}` : '';
}

/** An Options tab already open in this group. Undefined where the browser cannot say. */
async function optionsTabIn(groupId: number, url: string): Promise<number | undefined> {
  try {
    const pages = await chrome.runtime.getContexts({ contextTypes: ['TAB' as chrome.runtime.ContextType] });
    for (const page of pages) {
      if (page.documentUrl?.split('#')[0] !== url) continue;
      const tab = await chrome.tabs.get(page.tabId).catch(() => undefined);
      if (tab?.groupId === groupId) return tab.id;
    }
  } catch { /* An older browser has no `getContexts`: a new tab, then. */ }
  return undefined;
}

export async function openOptions(msg: OpenOptions, from: chrome.tabs.Tab | undefined): Promise<void> {
  const group = await liveGroup(await groupToOpenIn(await getSettings(), from));
  const url = chrome.runtime.getURL(PAGE);
  const hash = hashOf(msg);
  // A deep link always opens a page of its own; plain Options goes to the one that is
  // open. `openOptionsPage` does that for the whole browser, so from inside a group it
  // could leave for another: there, only one in this group counts.
  if (!hash) {
    if (!group) return chrome.runtime.openOptionsPage();
    const open = await optionsTabIn(group.groupId, url);
    if (open != null) {
      await chrome.tabs.update(open, { active: true });
      return;
    }
  }
  // No `openerTabId`: opened from a queue tab, the page would be adopted as that
  // posting's employer form (`adoptChildTab`).
  const tab = await chrome.tabs.create({ url: url + hash, ...(group ? { windowId: group.windowId } : {}) });
  if (tab.id != null) await joinGroup(tab.id, group);
}
