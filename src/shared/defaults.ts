import type { Profile, Settings, StoredState } from './types';
import { DEFAULT_MODAL_LAYOUT } from './modalLayout';

export const DEFAULT_PROFILE: Profile = {
  values: {},
  keywords: {},
  customFields: [],
};

export const DEFAULT_SETTINGS: Settings = {
  fillAutomatically: true,
  // On: every answer it remembers is named on the pill, with Undo beside it.
  learnFromTyping: true,
  learnTickBoxes: true,
  // On: the chip appears only in the box the user is in, and only on a form.
  offerFieldMenu: true,
  // On: the extension reads every page while it is on, so it should say so.
  showActivePill: true,
  // Off: a pill in the corner says the page was filled without covering it.
  openCardWhenFilled: false,
  pillPlace: null,
  // Two: a phone cannot hold more job pages in memory, and on a laptop two tabs
  // is still one to work in and one loading behind it.
  sessionBatchSize: 2,
  queueCarriesOn: false,
  modalLayout: DEFAULT_MODAL_LAYOUT,
  // On: it does nothing at all until a client is entered and an account
  // connected, so the first request is still one the user asked for.
  syncEnabled: true,
  // On: a change made here should reach the other browser without a press.
  syncAutomatically: true,
};

export const DEFAULT_STATE: StoredState = {
  profile: DEFAULT_PROFILE,
  lessons: [],
  jobUrls: [],
  settings: DEFAULT_SETTINGS,
};
