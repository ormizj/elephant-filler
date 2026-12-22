/**
 * Tab groups: a tab the worker creates opens outside any, so whatever the extension
 * opens has to be put into the one it belongs in. All of it — `tabs.group`,
 * `tab.groupId`, `tabs.query({ groupId })` — works without the `tabGroups` permission.
 */

import type { Settings } from '../shared/types';

const LOG = '[chromium-filler:tab-group]';

/** Chrome's `TAB_GROUP_ID_NONE`, which lives in an API we have no permission for. */
export const NO_GROUP = -1;

/** A tab group, and the window it is in. */
export interface TabGroup {
  groupId: number;
  windowId: number;
}

/**
 * The group as it is now. Asked of the browser each time, because a group goes with
 * its last tab: nothing in it means there is nothing to join.
 */
export async function liveGroup(groupId: number | undefined): Promise<TabGroup | undefined> {
  if (groupId == null || groupId === NO_GROUP) return undefined;
  const [tab] = await chrome.tabs.query({ groupId }).catch(() => []);
  return tab && { groupId, windowId: tab.windowId };
}

/**
 * Put a tab into a group. Never fatal: refused (the user is dragging a tab, the group
 * just closed, a browser without groups), the tab stays open, only outside it.
 */
export async function joinGroup(tabId: number, group: TabGroup | undefined): Promise<void> {
  if (!group) return;
  try {
    await chrome.tabs.group({ groupId: group.groupId, tabIds: tabId });
  } catch (e) {
    console.warn(LOG, 'could not join the tab group', e);
  }
}

/**
 * The group a page opened from `tab` belongs in: that tab's own. The popup is no tab,
 * so its presses come with none — then it is the tab in front, the one it was opened
 * over. The one place `openInSameGroup` is read.
 */
export async function groupToOpenIn(
  settings: Pick<Settings, 'openInSameGroup'>, tab: chrome.tabs.Tab | undefined,
): Promise<number> {
  if (!settings.openInSameGroup) return NO_GROUP;
  const from = tab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []))[0];
  return from?.groupId ?? NO_GROUP;
}
