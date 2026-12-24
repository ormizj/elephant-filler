/**
 * Options page: the job queue (session control + URL database), the profile —
 * your details and the other questions they fill, your answers, the CV and cover
 * letter, and the questions it leaves to you — behavior settings, Sync, and Help.
 *
 * The five areas are tabs rather than one long scroll — the queue is the only
 * part used daily, and on a phone it used to sit behind everything else.
 *
 * Everything explanatory on this page renders from `shared/help.ts`, never from
 * copy written here: the same words have to reach the review card, and two
 * copies of an explanation is how they end up contradicting each other.
 */

import type {
  CustomField, CustomFieldKind, DocKind, FieldId, FieldKey, JobUrlEntry, JobUrlStats, JobUrlStatus, Lesson, ModalLayout,
  Profile, Settings, TextFieldKey,
} from '../shared/types';
import type { SessionState, SyncState } from '../shared/messages';
import {
  activeLimits, ALL_LIMITS, clampLayout, DEFAULT_MODAL_LAYOUT, describeLimits, layoutLimits,
  modelledViewport, nudgeLayout, sampleScreen, snapLayout,
  type DragMode, type ModelledViewport, type ScreenMetrics, type ScreenSample,
} from '../shared/modalLayout';
// The real review modal, rendered over this page for the full-size preview —
// the same trick the dev harness uses. A mock of it would only ever be a lie
// about the thing being configured.
import { FillerModal, type ModalCallbacks, type ModalData } from '../content/modal/modal';
import { isPhonePart } from '../shared/phoneParts';
import { CURRENCY_CODES, currencyNames } from '../shared/salary';
import { getRates, type ExchangeRates } from '../shared/exchange';
import { FIELD_ORDER, FIELD_LABELS, LONG_TEXT_FIELDS } from '../shared/fieldKeys';
import { fieldLabel, fieldValue, isDerivedField, newCustomField } from '../shared/profileFields';
import { dropField, forget, lessonsFor } from '../shared/lessons';
import {
  alsoHits, answerFor, answerHits, applyChipEdit, lessonNote, lessonsWithout, profileWithout, questionCount, restoreLessons, restoreProfile,
  takeFrom, takenCount, wontFillHits,
  type AlsoHit, type AnswerList, type Taken,
} from '../shared/answerLists';
import { extractUrls } from '../shared/urlImport';
import {
  ALL_JOB_STATUSES, addUrls, applyStatus, deleteUrls, finishedAt, jobUrlStats, jobView, lastAddedAt,
  markDone, restoreUrls, unfinish, visibleUrls, type JobView, type RemovedPosting,
} from '../shared/jobUrls';
import {
  filterPostings, ADDED_PRESETS, dayStart, dayValue, EMPTY_FILTER, parseTerms, presetRange, tickedPostings, tickState, topSites,
  type PostingsFilter,
} from '../shared/postingsFilter';
import { MSG } from '../shared/messages';
import {
  getProfile, saveProfile, mutateProfile, getSettings, saveSettings,
  getLessons, mutateLessons,
  getJobUrls, mutateJobUrls, getQueueChoices,
} from '../shared/storage';
import {
  POSTINGS_ACTIONS, addableBatches, asksFirst, batchForAdd, batchIsOver, batchState, batchSummaries, openAllUrls, resolveAddTarget, shownAddTarget,
  type AddTarget, type BatchStateContext, type BatchSummary, type PostingsAction,
} from '../shared/batches';
import {
  ACTION_LABELS, ADDED_PRESET_LABELS, FINISHED_BATCHES_TEXT, JOB_STATUS_LABELS, JOB_VIEW_LABELS,
  NEW_BATCH_TEXT, QUEUE_CONTROL_ARIA,
  type PostingsConfirmContext, addedRangeText, addedText, batchAddText, batchName, batchOptionText, batchPickText,
  postingLine, postingsActionText, postingsGoText, postingsSummary,
  postingsConfirmButton, postingsConfirmText, postingsResultText, postingsUndoneText,
  ADD_MISSING_TEXT, addedToListText, alreadyAnsweredText, LIST_CONFIRM_BUTTON, listConfirmText, listCountText, listGoText, listResultText, listUndoneText,
  RATES_TEXT, phoneSplitLines, rateLines, salaryLines, type SplitLine,
} from '../shared/labels';
import { formatDay, formatDayTime, formatTime, relativeDay } from '../shared/timeText';
import { syncBadge } from '../shared/syncBadge';
import {
  buildSnapshot, deviceFingerprint, mergeIntoLocal, parseSnapshot, snapshotFilename,
  summarize as summarizeSnapshot, type SnapshotSummary,
} from '../shared/syncSnapshot';
import { SYNCED_SETTINGS, SYNC_DOMAINS } from '../shared/syncUnits';
import { getCv, getDoc, setDoc, clearDoc } from '../shared/cvStore';
import { previewType } from '../shared/docPreview';
import { foldText, pageOf } from '../shared/listSearch';
import { readSyncClient } from '../shared/syncConfig';
import {
  CONCEPT_HELP, DEVICE_ONLY_TEXT, FEEDBACK_HELP, FEEDBACK_KINDS, LOCAL_SCOPE_TEXT, POSTINGS_HELP, SETTINGS_HELP, SYNC_SCOPE_TEXT,
  SYNC_SETUP_STEPS, SYNC_TROUBLESHOOTING, type PostingsFilterKey, type GuideStep, type HelpEntry,
  type ScopeLine,
} from '../shared/help';
import {
  REPO_URL, environmentLine, githubUrl, mailtoUrl, readEnvironment, type AgentSource,
} from '../shared/feedback';
import { FEEDBACK_EMAIL } from '../shared/feedbackEmail';
import { helpButton, helpPanel, richText, trailHelp } from '../ui/help';
import { setLimitAttrs } from '../ui/limits';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * How many rows to render, and how many more each "Show more" adds. Ten: the
 * list is newest first, so the first ten are today's links, and a long history of
 * done postings is a press away rather than a scroll past.
 */
const PAGE_SIZE = 10;

function setStatus(el: HTMLElement, text: string, kind: 'ok' | 'err' | '' = ''): void {
  el.textContent = text;
  // Its other classes stay: a status line in an action bar is laid out by its own.
  const tone = (k: string) => { el.classList.remove('ok', 'err'); if (k) el.classList.add(k); };
  tone(kind);
  // Errors stay until the next action — they usually name something to fix.
  if (text && kind !== 'err') {
    // Its own words only: a message that came after it is not this timer's to take.
    setTimeout(() => { if (el.textContent === text) { el.textContent = ''; tone(''); } }, 3000);
  }
}

/* ---------------- Tabs ---------------- */

const TABS = ['queue', 'profile', 'questions', 'settings', 'sync', 'help'] as const;
type TabName = (typeof TABS)[number];

function selectTab(name: TabName, pushHash = true): void {
  const changed = $(`tab-${name}`).getAttribute('aria-selected') !== 'true';
  for (const tab of TABS) {
    const button = $(`tab-${tab}`);
    const panel = $(`panel-${tab}`);
    const active = tab === name;
    button.setAttribute('aria-selected', String(active));
    panel.hidden = !active;
  }
  // Which of the panel's two top corners a tab is standing on. The strip spans
  // the panel, so only the first and last tabs touch one; every other tab leaves
  // both corners exposed and they have to be rounded. See options.css.
  document.body.dataset.tabPos =
    name === TABS[0] ? 'first' : name === TABS[TABS.length - 1] ? 'last' : 'mid';
  // A tab switch is a navigation: the panel underneath has been replaced whole,
  // so keeping the old scroll offset opens the new one halfway down itself with
  // its first section — the one the tab is named after — above the viewport.
  //
  // Instant, not smooth: there is nothing left on screen to follow, and the
  // smooth scroll belongs to `revealSection`, which is a journey *to* a place.
  // Only on a real change, so the deep links that call `selectTab` and then
  // `revealSection` (boot, and the checklist's "Go →") are left alone when the
  // tab they name is already the open one.
  if (changed) window.scrollTo({ top: 0 });
  if (pushHash) location.hash = name;
}

const flashing = new WeakMap<Element, number>();

/**
 * Mark where a jump landed. Pressing the same Go twice has to re-play the ring,
 * and re-adding a class the element already carries restarts nothing — hence the
 * remove / reflow / add.
 */
function flashSection(el: HTMLElement): void {
  clearTimeout(flashing.get(el));
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  flashing.set(el, window.setTimeout(() => el.classList.remove('flash'), 1200));
}

/**
 * Take the user to a section, not just to its tab. A bare `scrollIntoView` parks
 * the heading behind the sticky topbar, and focusing the control would scroll it
 * back under there — hence the measured offset and `preventScroll`. The bar is
 * measured per call because the tab strip is taller once it wraps.
 */
function revealSection(id: string, focus?: string): void {
  const el = $(id);
  // A section in a view the tab's switch is not showing is shown first, like the
  // disclosure below — and the switch says so.
  showViewOf(el);
  // A section inside a folded disclosure is not there to be seen until it is
  // opened — and it has no height to scroll to either, so open it first.
  const fold = el.closest('details');
  if (fold) fold.open = true;
  const bar = document.querySelector<HTMLElement>('.topbar');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const top = el.getBoundingClientRect().top + window.scrollY - (bar?.offsetHeight ?? 0) - 12;
  window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
  if (focus) document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  flashSection(el);
}

/**
 * `#sites&create=<url>`, `#queue&at=import-section&focus=%23urls-paste` — and the
 * legacy bare `#create=<url>` the popup still sends.
 *
 * `at` is a section id and `focus` a selector inside it; together they are what
 * lets a caller name a *place* rather than a tab. See `revealSection`.
 */
function parseHash(): { tab?: TabName; at?: string; focus?: string } {
  const raw = location.hash.replace(/^#/, '');
  if (!raw) return {};
  const parts = raw.split('&');
  const tab = TABS.find((t) => t === parts[0]);
  const param = (name: string) => {
    const hit = parts.find((p) => p.startsWith(`${name}=`));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : undefined;
  };
  return { tab, at: param('at'), focus: param('focus') };
}

function initTabs(): void {
  for (const tab of TABS) {
    $(`tab-${tab}`).addEventListener('click', () => {
      // The open tab, pressed again, is the way back to its top — the strip is
      // sticky, so from anywhere down a long list the way out is one press.
      if ($(`tab-${tab}`).getAttribute('aria-selected') === 'true') {
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
        return;
      }
      selectTab(tab);
    });
  }
  initSectionSwitches();
  // "Open Questions ›" and its way back: to another tab and the section it names,
  // the way the Sync tab's "Open the setup guide ›" and the checklist's Go do.
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-tab]')) {
    button.addEventListener('click', () => {
      const tab = TABS.find((t) => t === button.dataset.tab);
      if (!tab) return;
      selectTab(tab);
      if (button.dataset.at) revealSection(button.dataset.at);
    });
  }
  // Arrow-key movement between tabs, as a tablist is expected to support.
  $('tab-queue').parentElement!.addEventListener('keydown', (e) => {
    const key = (e as KeyboardEvent).key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
    const current = TABS.findIndex((t) => $(`tab-${t}`).getAttribute('aria-selected') === 'true');
    const next = (current + (key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
    selectTab(TABS[next]);
    $(`tab-${TABS[next]}`).focus();
  });
}

/* ---------------- Section switch ---------------- */

/**
 * The switch at the top of Profile and Questions: one section at a time, so moving
 * between Your answers and the documents, or Also asked as and Won't fill, is one
 * press each way and never a long scroll down and back. Each button's
 * `data-sections` lists what its view shows; every other section of the tab is
 * hidden. The switch moves into the first section of the view it shows — inside a
 * section, the folder tab still joins the sheet below it.
 */
function initSectionSwitches(): void {
  for (const seg of document.querySelectorAll<HTMLElement>('.seg')) {
    const buttons = [...seg.querySelectorAll<HTMLButtonElement>('.seg-btn')];
    for (const button of buttons) {
      button.setAttribute('aria-controls', viewSections(button)[0]);
      button.addEventListener('click', () => showView(button));
    }
    seg.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.stopPropagation();
      const at = buttons.findIndex((b) => b.getAttribute('aria-selected') === 'true');
      const next = buttons[(at + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
      showView(next);
      next.focus();
    });
    // Roving focus from the start: Tab lands on the shown view's button only.
    showView(buttons.find((b) => b.getAttribute('aria-selected') === 'true') ?? buttons[0]);
  }
}

function viewSections(button: HTMLElement): string[] {
  return (button.dataset.sections ?? '').split(' ').filter(Boolean);
}

function showView(chosen: HTMLButtonElement): void {
  const seg = chosen.closest<HTMLElement>('.seg')!;
  for (const button of seg.querySelectorAll<HTMLButtonElement>('.seg-btn')) {
    const on = button === chosen;
    button.setAttribute('aria-selected', String(on));
    button.tabIndex = on ? 0 : -1;
    for (const id of viewSections(button)) $(id).hidden = !on;
  }
  const first = $(viewSections(chosen)[0]);
  if (seg.parentElement !== first) first.prepend(seg);
}

/** Show the view holding `el`, if a section switch has it hidden. */
function showViewOf(el: HTMLElement): void {
  const section = el.closest('section');
  if (!section?.hidden || !section.id) return;
  const button = [...document.querySelectorAll<HTMLButtonElement>('.seg-btn')]
    .find((b) => viewSections(b).includes(section.id));
  if (button) showView(button);
}

/**
 * Say, in a gradient at each end of the page, that there is more of it.
 *
 * This page scrolls in the window and the platform scrollbar is an overlay that
 * is invisible at rest, so a section clipped by the bottom of the viewport looks
 * exactly like a section that ends there — which is the whole reason the queue's
 * lower rows and the simulator's buttons kept going unnoticed.
 *
 * A `ResizeObserver` on `<main>` and not just a scroll listener: switching tab,
 * opening a `?`, and rendering the queue all change how far the page scrolls
 * without scrolling it, and a fade left showing at the very bottom is worse than
 * no fade at all. The 4px slack absorbs fractional device-pixel scroll heights,
 * where `scrollY` never quite reaches its own maximum.
 */
function initScrollFade(): void {
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const tokens = [];
    if (window.scrollY > 4) tokens.push('up');
    if (window.scrollY < max - 4) tokens.push('down');
    document.body.dataset.scroll = tokens.join(' ');
    // An action bar, stuck under the tabs: the fade there would wash over it.
    const tabs = document.querySelector('.topbar')!.getBoundingClientRect().bottom;
    document.body.toggleAttribute('data-bar-stuck', [...document.querySelectorAll('.action-bar')].some((el) => {
      const bar = el.getBoundingClientRect();
      return bar.height > 0 && bar.top <= tabs + 1 && bar.bottom > tabs;
    }));
  };
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  new ResizeObserver(update).observe(document.querySelector('main')!);
  // What sticks under the tabs (the Postings action bar) needs their height, and the
  // strip is taller once it wraps.
  const bar = document.querySelector<HTMLElement>('.topbar')!;
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--topbar-h', `${bar.offsetHeight}px`);
  }).observe(bar);
  update();
}

/* ---------------- Profile ---------------- */

/**
 * Write back only the fields a given form owns, leaving the rest of the profile
 * alone. Two forms now edit `profile.values` — the grid here and the cover
 * letter's own section — and the old "collect everything, replace `values`"
 * would have had each of them delete the other's field on save.
 */
async function saveValues(inputs: Iterable<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>): Promise<void> {
  const current = await getProfile();
  const values: Profile['values'] = { ...current.values };
  for (const el of inputs) {
    const key = el.dataset.field as TextFieldKey;
    const v = el.value.trim();
    if (v) values[key] = v;
    else delete values[key];
  }
  await saveProfile({ ...current, values });
}

/** A form whose edits need an explicit Save, with the dirty bar that says so. */
function bindSavebar(form: HTMLElement, savebar: HTMLElement, save: () => Promise<void>): void {
  // The behavior settings save silently on change while these forms need an
  // explicit Save; the difference has to be visible, or edits get lost on a
  // tab switch. The bar appears the moment anything is dirty.
  form.addEventListener('input', () => { savebar.hidden = false; });
  window.addEventListener('beforeunload', (e) => {
    if (!savebar.hidden) e.preventDefault();
  });
  savebar.querySelector('button')!.addEventListener('click', async () => {
    await save();
    savebar.hidden = true;
  });
}

/** The two numbers a form asks for, under their own heading in Your details. */
const PHONE_FIELDS: ReadonlySet<FieldKey> = new Set(['phone', 'phoneLocal']);

/**
 * The names, under their own heading, in the order they are typed: the name as
 * written, then its Latin spelling — two rows of three on a wide screen.
 */
const NAME_FIELDS: readonly FieldKey[] = [
  'firstName', 'lastName', 'fullName', 'firstNameLatin', 'lastNameLatin', 'fullNameLatin',
];

async function initProfile(): Promise<void> {
  const form = $('profile-form');
  const container = $('profile-fields');
  const phoneGrid = $('phone-fields');
  const nameGrid = $('name-fields');
  const savebar = $('profile-savebar');
  const profile = await getProfile();
  const nameHint = $('name-hint');
  nameHint.textContent = CONCEPT_HELP.latinNames.short ?? '';
  attachHelp(nameHint, CONCEPT_HELP.latinNames);

  // `FIELD_ORDER`, so the form you type into is in the same order as the report
  // you read afterwards. The two documents are excluded — each has its own
  // section below, because each is a file as well as (or instead of) a value.
  // The parts of a phone number are not kept — they are read off the two numbers,
  // and shown under them as they split (`splitBlock`). The two numbers have a
  // heading of their own, but share the form's one Save.
  // The names first, under their own heading; then everything else in report order.
  const fields = [...NAME_FIELDS, ...FIELD_ORDER.filter((f) => !NAME_FIELDS.includes(f))];
  for (const field of fields) {
    if (field === 'resume' || field === 'coverLetter' || isDerivedField(field)) continue;
    const key = field as TextFieldKey;
    const label = document.createElement('label');
    label.className = LONG_TEXT_FIELDS.has(field) ? 'field wide' : 'field';
    const words = document.createElement('span');
    words.className = 'field-label';
    words.textContent = FIELD_LABELS[field];
    label.appendChild(words);
    // Prose gets a text area across the whole grid — "Additional information" is a
    // paragraph, and a one-line box would hide all of it but the first words.
    const input = LONG_TEXT_FIELDS.has(field) ? document.createElement('textarea') : document.createElement('input');
    if (input instanceof HTMLTextAreaElement) input.rows = 4;
    input.dataset.field = key;
    input.value = profile.values[key] ?? '';
    label.appendChild(input);
    (NAME_FIELDS.includes(field) ? nameGrid : PHONE_FIELDS.has(field) ? phoneGrid : container).appendChild(label);
    if (field === 'phoneLocal') phoneGrid.appendChild(
      splitBlock(phoneGrid, 'phone-split', CONCEPT_HELP.phoneParts, (v) => phoneSplitLines(v('phone'), v('phoneLocal'))),
    );
  }

  const salaryGrid = $('salary-fields');
  const salaryHint = $('salary-hint');
  salaryHint.textContent = CONCEPT_HELP.salary.short ?? '';
  buildSalaryFields(salaryGrid, profile.values);
  salaryGrid.appendChild(splitBlock(salaryGrid, 'salary-split', CONCEPT_HELP.salary, () => salaryLines(salaryTyped(salaryGrid))));
  initRates(salaryGrid);

  bindSavebar(form, savebar, async () => {
    await saveValues(form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[data-field]'));
    setStatus($('profile-status'), 'Saved', 'ok');
  });
}

/** One line of what a kind of box, or a currency, gets. */
function splitLine(line: SplitLine): HTMLLIElement {
  const li = document.createElement('li');
  const name = document.createElement('span');
  name.className = 'split-label';
  name.textContent = line.label;
  const text = document.createElement('span');
  text.className = line.ok ? 'split-parts' : 'split-parts split-none';
  text.textContent = line.text;
  li.append(name, text);
  return li;
}

/**
 * What forms will get from the values above it, redrawn as they are typed — so moving a
 * space in a phone number, or a figure of the salary, shows its effect before anything
 * is saved. A caption over lines of text, so not a label.
 */
function splitBlock(
  form: HTMLElement, id: string, help: HelpEntry, linesFor: (value: (key: TextFieldKey) => string) => SplitLine[],
): HTMLElement {
  const block = document.createElement('div');
  block.className = 'field wide';
  block.id = id;
  const title = document.createElement('span');
  title.className = 'field-label';
  title.textContent = help.title;
  const lines = document.createElement('ul');
  lines.className = 'split-lines';
  block.append(title, lines);
  attachHelp(title, help);

  const value = (key: TextFieldKey) =>
    form.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${key}"]`)?.value ?? '';
  const draw = () => {
    const split = linesFor(value);
    block.hidden = split.length === 0;
    lines.replaceChildren(...split.map(splitLine));
  };
  form.addEventListener('input', draw);
  // Drawn once its boxes exist: this block may be added before the last of them.
  queueMicrotask(draw);
  return block;
}

/** The salary as the form holds it now, saved or not. */
function salaryTyped(grid: HTMLElement): Profile['values'] {
  return Object.fromEntries([...grid.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-field]')]
    .map((el) => [el.dataset.field, el.value]));
}

/**
 * The note that a salary is converted for a form asking in another currency, and a list
 * to see it in one: nothing shown while it says "Choose a currency". The rates are fetched when
 * a currency is picked (at most once a day, by the worker), against the one chosen above.
 */
function initRates(grid: HTMLElement): void {
  const status = $('rates-status');
  const result = $('rates-result');
  const pick = $<HTMLSelectElement>('rates-pick');
  let rates: ExchangeRates | undefined;
  // The last line of the block above it: it is about those amounts, and goes with them.
  const block = $('salary-split');
  const note = document.createElement('p');
  note.id = 'rates-note';
  note.className = 'hint';
  block.append(note);
  note.textContent = CONCEPT_HELP.conversion.short ?? '';
  attachHelp(note, CONCEPT_HELP.conversion);

  // Every currency but the one chosen above, which the rates are against.
  let listedFor: string | undefined;
  const list = (ours: string) => {
    if (listedFor === ours) return;
    listedFor = ours;
    const before = pick.value;
    const others = (codes: readonly string[]) => codes.filter((c) => c !== ours).map(currencyOption);
    pick.replaceChildren(new Option(RATES_TEXT.choose, ''), ...others(COMMON_CURRENCIES), document.createElement('hr'),
      ...others(CURRENCY_CODES.filter((c) => !COMMON_CURRENCIES.includes(c))));
    pick.value = before === ours ? '' : before;
    $('rates-pick-label').textContent = RATES_TEXT.pick(ours);
  };
  const draw = () => {
    const values = salaryTyped(grid);
    const ours = values.salaryCurrency ?? '';
    list(ours);
    // With no salary there is nothing to convert. The block has redrawn by now: it decides.
    $('rates-grid').hidden = block.hidden;
    const code = pick.value;
    result.hidden = block.hidden || !code || !rates;
    if (!code || !rates) return;
    const lines = rateLines(values, rates, code);
    $('rates-lines').replaceChildren(...lines.map(splitLine));
    $('rates-from').textContent = lines.length ? RATES_TEXT.from(formatDayTime(rates.at))
      : !ours ? RATES_TEXT.noCurrency : RATES_TEXT.none(rates.perEuro[ours] ? code : ours);
  };
  queueMicrotask(draw);
  grid.addEventListener('input', draw);

  let fresh = false;
  let getting = false;
  const get = async () => {
    if (fresh || getting) return;
    getting = true;
    // Set by hand: `setStatus` takes a plain line away after three seconds, and the
    // first answer can take longer.
    status.classList.remove('err');
    status.textContent = RATES_TEXT.getting;
    const reply = await sendBg<{ ok: boolean }>(MSG.NEED_RATES, { pressed: true });
    // An older table is still worth showing: it is what the forms go by, and it says when.
    rates = await getRates();
    fresh = !!reply?.ok;
    getting = false;
    const failed = !fresh && !!pick.value;
    setStatus(status, failed ? RATES_TEXT.failed : '', failed ? 'err' : '');
    draw();
  };
  // Only a look: picking one here is no edit of the profile, so the savebar does not hear it.
  pick.addEventListener('input', (e) => e.stopPropagation());
  pick.addEventListener('change', (e) => {
    e.stopPropagation();
    draw();
    if (pick.value) void get();
    else if (!getting) setStatus(status, '');
  });
}

const MONTHLY_AMOUNTS: ReadonlyArray<[TextFieldKey, string]> = [
  ['salaryMonthlyMin', 'Monthly minimum'], ['salaryMonthlyMax', 'Monthly maximum'],
];
const YEARLY_AMOUNTS: ReadonlyArray<[TextFieldKey, string]> = [
  ['salaryYearlyMin', 'Yearly minimum'], ['salaryYearlyMax', 'Yearly maximum'],
];
/** Listed first, before every other currency by its code. */
const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'ILS'];
const currencyOption = (code: string) => new Option([code, currencyNames(code)[0]].filter(Boolean).join(' · '), code);

/**
 * The expected salary: four amounts, a currency, and which period a form that does not
 * say gets — a period to a row on a wide screen, its minimum beside its maximum. The
 * amounts are text boxes, so "25,000" and "25k" are read as they are typed.
 */
function buildSalaryFields(grid: HTMLElement, values: Profile['values']): void {
  const add = (key: TextFieldKey, name: string, control: HTMLInputElement | HTMLSelectElement) => {
    const label = document.createElement('label');
    label.className = 'field';
    const words = document.createElement('span');
    words.className = 'field-label';
    words.textContent = name;
    control.dataset.field = key;
    control.value = values[key] ?? '';
    label.append(words, control);
    grid.appendChild(label);
  };
  const addAmounts = (amounts: typeof MONTHLY_AMOUNTS) => {
    for (const [key, name] of amounts) {
      const input = document.createElement('input');
      input.inputMode = 'decimal';
      add(key, name, input);
    }
  };
  addAmounts(MONTHLY_AMOUNTS);

  const currency = document.createElement('select');
  const kept = values.salaryCurrency;
  const rest = CURRENCY_CODES.filter((c) => !COMMON_CURRENCIES.includes(c));
  if (kept && !COMMON_CURRENCIES.includes(kept) && !rest.includes(kept)) rest.unshift(kept);
  currency.append(new Option('Not set', ''), ...COMMON_CURRENCIES.map(currencyOption), document.createElement('hr'), ...rest.map(currencyOption));
  add('salaryCurrency', 'Currency', currency);
  addAmounts(YEARLY_AMOUNTS);

  // Monthly is what no choice means, so it is kept as none.
  const period = document.createElement('select');
  period.append(new Option('Monthly', ''), new Option('Yearly', 'yearly'));
  add('salaryDefaultPeriod', 'When a form doesn’t say, use', period);
}

/* ---------------- Wordings ---------------- */

/** A chip the editor shows but does not own: a question learned from an answer. */
interface FixedChip {
  text: string;
  /** What ties it to more than its wording — "in “reference 1”", "on site.com only". */
  note?: string;
  aria: string;
  onRemove(): void;
}

/**
 * A list of wordings as chips, with a box to add one. Enter or a comma adds what
 * is typed; × on a chip removes it. `onChange` gets the whole new list — the
 * caller decides where it is stored. `fixed` chips come first — the questions a
 * field fills because an answer taught it, quoted, each with its own ×.
 */
function chipEditor(
  values: string[], placeholder: string, label: string, onChange: (next: string[]) => void, fixed: FixedChip[] = [],
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'chipedit';
  let list = [...values];

  const fixedChip = (f: FixedChip): HTMLElement => {
    const chip = document.createElement('span');
    chip.className = 'chip chipedit-chip chip-learned';
    const text = document.createElement('span');
    text.textContent = `“${f.text}”`;
    chip.append(text);
    if (f.note) {
      const note = document.createElement('small');
      note.className = 'chip-note';
      note.textContent = f.note;
      chip.append(note);
    }
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'chipedit-x';
    x.textContent = '×';
    x.setAttribute('aria-label', f.aria);
    x.addEventListener('click', () => f.onRemove());
    chip.append(x);
    return chip;
  };

  const draw = () => {
    wrap.replaceChildren(...fixed.map(fixedChip), ...list.map((v, i) => {
      const chip = document.createElement('span');
      chip.className = 'chip chipedit-chip';
      const text = document.createElement('span');
      text.textContent = v;
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'chipedit-x';
      x.textContent = '×';
      x.setAttribute('aria-label', `Remove “${v}”`);
      x.addEventListener('click', () => {
        list = list.filter((_, j) => j !== i);
        onChange(list);
        draw();
        input.focus();
      });
      chip.append(text, x);
      return chip;
    }), input);
  };

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'chipedit-input';
  input.placeholder = placeholder;
  input.setAttribute('aria-label', label);
  const commit = () => {
    const words = input.value.split(',').map((w) => w.trim()).filter(Boolean)
      .filter((w) => !list.some((x) => x.toLowerCase() === w.toLowerCase()));
    input.value = '';
    if (!words.length) return;
    list = [...list, ...words];
    onChange(list);
    draw();
    input.focus();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
    if (e.key === 'Backspace' && !input.value && list.length) {
      list = list.slice(0, -1);
      onChange(list);
      draw();
      input.focus();
    }
  });
  input.addEventListener('blur', commit);
  draw();
  return wrap;
}

/* ---------------- Long lists ---------------- */

/**
 * Your answers, Also asked as and Won't fill grow by themselves with every form
 * answered, so each is shown like the Postings: ten at a time, Show more for the
 * rest, under a search box and a bar whose one button takes everything the search
 * shows. The query and the count live here, outside the DOM, so a redraw (an answer
 * remembered in another tab) keeps the user's place.
 */
const listViews: Record<AnswerList, { query: string; shown: number }> = {
  custom: { query: '', shown: PAGE_SIZE },
  also: { query: '', shown: PAGE_SIZE },
  wontfill: { query: '', shown: PAGE_SIZE },
};

function initListView(key: AnswerList, render: () => Promise<void>): void {
  const view = listViews[key];
  bulkBars[key] = createBulkBar(key);
  $<HTMLInputElement>(`${key}-search`).addEventListener('input', (e) => {
    view.query = (e.target as HTMLInputElement).value;
    view.shown = PAGE_SIZE;
    // The question was about what the last search showed.
    bulkBars[key]?.withdraw();
    void render();
  });
  $(`${key}-more`).addEventListener('click', () => {
    view.shown += PAGE_SIZE;
    void render();
  });
}

/**
 * Put one entry of a list on the page, open: the one just added, or the one a question
 * has already. Its search goes, and the page grows to reach it (`at`, its place).
 */
async function showCard(key: 'custom' | 'also', field: FieldId, at: number): Promise<void> {
  listViews[key].query = '';
  $<HTMLInputElement>(`${key}-search`).value = '';
  listViews[key].shown = Math.max(listViews[key].shown, Math.ceil((at + 1) / PAGE_SIZE) * PAGE_SIZE);
  openCards.add(field);
  await renderAnswers();
}

/** A part the add form still needs: say which, and go to its box. */
function askFor(status: HTMLElement, missing: keyof typeof ADD_MISSING_TEXT, box: HTMLElement): void {
  setStatus(status, ADD_MISSING_TEXT[missing], 'err');
  box.focus();
}

/**
 * The page of `hits` (what the list's search finds) to draw, with the search box, Show
 * more and "No … matches" set to match. The search box is there whenever the list has
 * anything in it, or a query is still in the box.
 */
function pageView<T>(key: AnswerList, hits: T[], total: number): T[] {
  const view = listViews[key];
  $(`${key}-search`).hidden = total === 0 && !view.query;
  const { page, left } = pageOf(hits, view.shown);
  const more = $<HTMLButtonElement>(`${key}-more`);
  more.hidden = left === 0;
  more.textContent = `Show more (${left} left)`;
  $(`${key}-nomatch`).hidden = !(total > 0 && hits.length === 0);
  return page;
}

/**
 * The bar on top of each of the three lists: how many its search shows, and one
 * button that takes them all — off the page or not. It always asks first, in the
 * bar, and says what it did there with an Undo, held like Postings'.
 */
interface BulkBar {
  /** Draw the counts for what is stored now. */
  draw(profile: Profile, lessons: Lesson[]): void;
  /** Take an open question back. */
  withdraw(): void;
}
const bulkBars: Partial<Record<AnswerList, BulkBar>> = {};

function createBulkBar(key: AnswerList): BulkBar {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, part?: string, text = '') => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (part) el.id = `${key}-${part}`;
    el.textContent = text;
    return el;
  };
  // Won't fill's press gives questions back: nothing is lost, so nothing is red.
  const danger = key === 'wontfill' ? '' : 'btn-danger';
  const count = make('span', 'action-bar-count', 'count');
  count.setAttribute('role', 'status');
  const act = make('div', 'action-bar-act');
  const go = make('button', danger, 'go');
  act.append(go);

  const confirm = make('div', `action-bar-confirm${danger && ' removes'}`, 'confirm');
  confirm.setAttribute('role', 'group');
  confirm.setAttribute('aria-labelledby', `${key}-confirm-label`);
  const question = make('p', '', 'confirm-label');
  const answers = make('div', 'action-bar-act');
  const really = make('button', danger || 'btn-primary', 'really', LIST_CONFIRM_BUTTON[key]);
  const cancel = make('button', '', 'cancel', 'Cancel');
  answers.append(really, cancel);
  confirm.append(question, answers);

  const result = make('span', 'add-result action-bar-line', 'result');
  const said = make('span', '', 'result-text');
  said.setAttribute('role', 'status');
  const undo = make('button', 'btn-ghost', 'undo', 'Undo');
  result.append(said, undo);
  const status = make('span', 'status action-bar-line', 'bulk-status');
  status.setAttribute('role', 'status');
  confirm.hidden = true;
  result.hidden = true;
  $(`${key}-bar`).append(count, act, confirm, result, status);

  let asking = false;
  let last: Taken | undefined;
  let stored: { profile: Profile; lessons: Lesson[]; syncOn: boolean } | undefined;

  const paint = () => {
    if (!stored) return;
    const now = takeFrom(key, listViews[key].query, stored.profile, stored.lessons);
    const n = takenCount(key, now);
    const total = takenCount(key, takeFrom(key, '', stored.profile, stored.lessons));
    if (n === 0) asking = false;
    count.textContent = listCountText(key, n, total);
    count.hidden = n === 0;
    go.textContent = listGoText(key, n);
    act.hidden = asking || n === 0;
    confirm.hidden = !asking;
    question.textContent = asking
      ? listConfirmText(key, n, { linked: now.lessons.length, syncOn: stored.syncOn }) : '';
    // An Undo outlives its list: it is the way back from an emptied one.
    $(`${key}-acted`).hidden = n === 0 && result.hidden;
  };
  const read = async () => {
    const [profile, lessons, settings] = await Promise.all([getProfile(), getLessons(), getSettings()]);
    stored = { profile, lessons, syncOn: settings.syncEnabled };
  };
  const hideResult = () => {
    clock.stop();
    last = undefined;
    result.hidden = true;
    said.textContent = '';
    paint();
  };
  const clock = holdableResult(result, hideResult);
  const withdraw = () => {
    if (!asking) return;
    asking = false;
    paint();
  };
  const back = () => {
    withdraw();
    go.focus();
  };

  go.addEventListener('click', async () => {
    await read();
    status.textContent = '';
    hideResult();
    asking = true;
    paint();
    if (asking) cancel.focus();
  });
  cancel.addEventListener('click', back);
  confirm.addEventListener('keydown', (e) => { if (e.key === 'Escape') back(); });
  really.addEventListener('click', async () => {
    // Read again on the press: an answer may have been learned since the draw.
    await read();
    asking = false;
    const taken = takeFrom(key, listViews[key].query, stored!.profile, stored!.lessons);
    const n = takenCount(key, taken);
    if (n > 0) {
      if (taken.fields.length || taken.words.length) await mutateProfile((p) => profileWithout(p, taken));
      if (taken.fields.length || taken.lessons.length) await mutateLessons((l) => lessonsWithout(l, taken));
      last = taken;
      said.textContent = listResultText(key, n);
      result.hidden = false;
      clock.arm();
    }
    await renderAnswers();
  });
  undo.addEventListener('click', async () => {
    const taken = last;
    hideResult();
    if (!taken) return;
    if (taken.fields.length || taken.words.length) await mutateProfile((p) => restoreProfile(p, taken));
    if (taken.lessons.length) await mutateLessons((l) => restoreLessons(l, taken));
    await renderAnswers();
    setStatus(status, listUndoneText(key, takenCount(key, taken)), 'ok');
  });

  return {
    draw(profile, lessons) {
      stored = { profile, lessons, syncOn: stored?.syncOn ?? false };
      paint();
    },
    withdraw,
  };
}

/** The bars alone, for a change made while the user is editing a list: the counts move, the boxes stay. */
async function renderBulkBars(): Promise<void> {
  const [profile, lessons] = await Promise.all([getProfile(), getLessons()]);
  for (const bar of Object.values(bulkBars)) bar.draw(profile, lessons);
}

/** The count on a section switch's button — nothing at all for an empty list. */
function setSegCount(id: string, n: number): void {
  $(id).textContent = n ? String(n) : '';
}

/* ---------------- The questions a field fills ---------------- */

/** Learned questions as chips, each with a × that forgets it. */
function learnedChips(lessons: Lesson[]): FixedChip[] {
  return lessons.map((lesson) => ({
    text: lesson.label,
    note: lessonNote(lesson),
    aria: `Stop filling “${lesson.label}” with this`,
    onRemove: () => void forgetLesson(lesson.id),
  }));
}

async function forgetLesson(id: string): Promise<void> {
  await mutateLessons((l) => forget(l, id));
  await renderAnswers();
}

/** Everything on the tab that lists what fills which question, drawn again. */
async function renderAnswers(): Promise<void> {
  await Promise.all([renderAlsoAsked(), renderCustomFields(), renderWontFill()]);
}

/* ---------------- Also asked as ---------------- */

/**
 * The other questions the built-in details fill: the wordings the user gave them,
 * and the questions remembered from their answers ("Preferred contact" → Email).
 * Only the details that have any — two dozen empty editors would bury the form —
 * and one row to add a wording to any detail, for the board that asks for
 * "Christian name".
 */
async function renderAlsoAsked(): Promise<void> {
  const [profile, lessons] = await Promise.all([getProfile(), getLessons()]);
  const all = alsoHits(profile, lessons, '');
  const page = pageView('also', alsoHits(profile, lessons, listViews.also.query), all.length);
  bulkBars.also?.draw(profile, lessons);
  // A search opens every card it found, on the questions that match alone.
  const searching = !!listViews.also.query.trim();
  $('also-list').replaceChildren(...page.map((hit) => alsoCard(profile, hit, searching || openCards.has(hit.field))));
  $('also-empty').hidden = all.length > 0;
  // Counted in questions, like Won't fill beside it — not in cards.
  setSegCount('seg-n-also', all.reduce((n, hit) => n + hit.total, 0));
}

/**
 * The cards of Your answers and Also asked as that are open. Folded is the resting
 * state — ten open cards were a wall — and a redraw must not fold the one the user is
 * working in.
 */
const openCards = new Set<FieldId>();

interface FoldCard {
  card: HTMLElement;
  /** Word the head again, after an edit in the body. */
  head(name: string, value: string, count: string): void;
}

/**
 * The one card of both lists: a line with what it is, its value and how many questions
 * it fills, which opens on `body`. The whole head is the one control: a press anywhere
 * on the line opens it.
 */
function foldCard(field: FieldId, body: HTMLElement, open: boolean): FoldCard {
  const card = document.createElement('div');
  card.className = 'custom-card';
  card.dataset.field = field;
  body.id = `card-body-${field}`;
  body.hidden = !open;

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'fold-head';
  head.setAttribute('aria-expanded', String(open));
  head.setAttribute('aria-controls', body.id);
  const name = document.createElement('b');
  const value = document.createElement('span');
  value.className = 'fold-value';
  const count = document.createElement('span');
  count.className = 'fold-count';
  const caret = document.createElement('span');
  caret.className = 'fold-caret';
  caret.setAttribute('aria-hidden', 'true');
  head.append(name, value, count, caret);
  head.addEventListener('click', () => {
    const now = body.hidden;
    body.hidden = !now;
    head.setAttribute('aria-expanded', String(now));
    if (now) openCards.add(field); else openCards.delete(field);
  });
  card.append(head, body);
  return {
    card,
    head(n, v, c) {
      name.textContent = n;
      // One line, whatever the answer: a tick-box group's choices are one per line.
      value.textContent = v.split('\n').map((line) => line.trim()).filter(Boolean).join(', ');
      count.textContent = c;
    },
  };
}

function alsoCard(profile: Profile, hit: AlsoHit, open: boolean): HTMLElement {
  const { field } = hit;
  const label = fieldLabel(profile, field);
  // Under a search the card holds only the wordings that match: an edit must not drop the rest.
  let shown = hit.words;
  let { total } = hit;
  const drawHead = () => fold.head(
    label, fieldValue(profile, field) ?? '', listCountText('also', shown.length + hit.lessons.length, total),
  );
  const editor = chipEditor(shown, 'Add a wording…', `Other wordings for ${label}`, (next) => {
    const before = shown;
    shown = next;
    total += next.length - before.length;
    drawHead();
    void mutateProfile((p) => ({
      ...p, keywords: { ...p.keywords, [field]: applyChipEdit(p.keywords?.[field] ?? [], before, next) },
    })).then(() => setStatus($('also-bulk-status'), 'Saved', 'ok'));
  }, learnedChips(hit.lessons));
  const fold = foldCard(field, editor, open);
  fold.card.classList.add('also-card');
  drawHead();
  return fold.card;
}

function initAlsoAsked(): Promise<void> {
  const select = $<HTMLSelectElement>('wording-field');
  const text = $<HTMLInputElement>('wording-text');
  const choose = new Option('Which detail?', '');
  choose.disabled = true;
  choose.selected = true;
  select.replaceChildren(choose, ...FIELD_ORDER.filter((f) => !isPhonePart(f)).map((f) => new Option(FIELD_LABELS[f], f)));
  const status = $('wordings-status');
  initListView('also', renderAlsoAsked);
  $('wording-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const field = select.value as FieldKey | '';
    const words = text.value.split(',').map((w) => w.trim()).filter(Boolean);
    if (!field) return askFor(status, 'detail', select);
    if (!words.length) return askFor(status, 'wording', text);
    // Cleared before the write: a second press has nothing to add twice.
    text.value = '';
    select.value = '';
    await mutateProfile((p) => {
      const have = p.keywords?.[field] ?? [];
      const fresh = words.filter((w) => !have.some((x) => x.toLowerCase() === w.toLowerCase()));
      return fresh.length ? { ...p, keywords: { ...p.keywords, [field]: [...have, ...fresh] } } : p;
    });
    const hits = alsoHits(await getProfile(), await getLessons(), '');
    await showCard('also', field, hits.findIndex((h) => h.field === field));
    setStatus(status, addedToListText(words, FIELD_LABELS[field]), 'ok');
    select.focus();
  });
  return renderAlsoAsked();
}

/* ---------------- Your answers ---------------- */

const KIND_LABELS: Record<CustomFieldKind, string> = {
  text: 'Short answer',
  longText: 'Long answer',
  yesNo: 'Yes / No',
  choices: 'Several choices',
};

/** Save one custom field's edit, without rewriting the others. */
async function patchCustomField(id: string, patch: Partial<CustomField>): Promise<void> {
  await mutateProfile((p) => ({
    ...p,
    customFields: (p.customFields ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
  }));
  setStatus($('custom-bulk-status'), 'Saved', 'ok');
}

type AnswerControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** The answer box, shaped by the kind: a line, a paragraph, or Yes/No. The card's and the add form's. */
function answerControl(kind: CustomFieldKind, value: string): AnswerControl {
  if (kind === 'yesNo') {
    const select = document.createElement('select');
    select.className = 'custom-value';
    for (const v of ['', 'Yes', 'No']) select.append(new Option(v || 'Choose…', v));
    // A value that is neither leaves it at Choose…, not at nothing.
    select.value = value === 'Yes' || value === 'No' ? value : '';
    return select;
  }
  const lines = kind === 'longText' || kind === 'choices';
  const box = lines ? document.createElement('textarea') : document.createElement('input');
  box.className = 'custom-value';
  if (box instanceof HTMLTextAreaElement) box.rows = 3;
  box.value = value;
  // The boxes of a "select all that apply", ticked by their words.
  box.placeholder = kind === 'choices' ? 'One choice per line' : 'Your answer';
  return box;
}

function kindOptions(): HTMLOptionElement[] {
  return Object.entries(KIND_LABELS).map(([k, label]) => new Option(label, k));
}

/** A label over its control, as every field on the page is. */
function labelledField(words: string, control: HTMLElement): HTMLLabelElement {
  const field = document.createElement('label');
  field.className = 'field';
  const cap = document.createElement('span');
  cap.className = 'field-label';
  cap.textContent = words;
  field.append(cap, control);
  return field;
}

function customCard(stored: CustomField, lessons: Lesson[], open: boolean): HTMLElement {
  // The card's own copy, kept to what was edited here: nothing is redrawn under the user.
  let field = stored;
  const body = document.createElement('div');
  body.className = 'stack';
  const fold = foldCard(field.id, body, open);
  if (field.learned) fold.card.classList.add('is-learned');
  const drawHead = () => fold.head(
    field.label, field.value, listCountText('also', questionCount(field, lessons), questionCount(field, lessons)),
  );
  const edit = (patch: Partial<CustomField>) => {
    field = { ...field, ...patch };
    drawHead();
    void patchCustomField(field.id, patch);
  };
  drawHead();

  // The same three fields, in the same places, as the form that adds one.
  const name = document.createElement('input');
  name.className = 'custom-name';
  name.value = field.label;
  name.addEventListener('change', () => {
    const label = name.value.trim();
    if (label) edit({ label });
    else name.value = field.label;
  });

  const kind = document.createElement('select');
  kind.className = 'custom-kind';
  kind.append(...kindOptions());
  kind.value = field.kind;

  const drawAnswer = () => {
    const box = answerControl(field.kind, field.value);
    box.addEventListener('change', () => edit({ value: box.value.trim() }));
    return box;
  };
  const answer = labelledField('Answer', drawAnswer());
  answer.classList.add('wide');
  kind.addEventListener('change', () => {
    edit({ kind: kind.value as CustomFieldKind });
    answer.querySelector('.custom-value')!.replaceWith(drawAnswer());
  });
  if (field.learned) {
    const meta = document.createElement('small');
    meta.className = 'field-hint custom-meta';
    meta.textContent = 'Remembered from your answers — it changes when you give a different one.';
    answer.append(meta);
  }
  const grid = document.createElement('div');
  grid.className = 'field-grid pair';
  grid.append(labelledField('Question', name), labelledField('Kind', kind), answer);

  // Not a <label>: it holds a row of chips, each with its own ×.
  const words = document.createElement('div');
  words.className = 'field';
  const wordsCap = document.createElement('span');
  wordsCap.className = 'field-label';
  wordsCap.textContent = 'Fills questions like';
  words.append(wordsCap, chipEditor(field.keywords, 'Add a wording…', `Questions ${field.label} fills`, (next) => {
    edit({ keywords: next });
  }, learnedChips(lessonsFor(lessons, field.id))));

  // Remove asks first when questions point at the answer: they would be forgotten
  // with it, and each is something an answer taught, not something to lose by a
  // stray press. The confirm is the button itself, worded with the count.
  const used = lessonsFor(lessons, field.id).length;
  const remove = document.createElement('button');
  // Quiet: one answer's Remove, on every card — the outlined red is for removing many.
  remove.className = 'btn-ghost btn-danger custom-remove';
  remove.textContent = 'Remove';
  let armed = false;
  remove.addEventListener('click', async () => {
    if (used && !armed) {
      armed = true;
      remove.textContent = `Remove, and the ${used === 1 ? 'question' : `${used} questions`} it fills?`;
      return;
    }
    openCards.delete(field.id);
    await mutateProfile((p) => ({ ...p, customFields: (p.customFields ?? []).filter((f) => f.id !== field.id) }));
    await mutateLessons((l) => dropField(l, field.id));
    await renderAnswers();
  });
  remove.addEventListener('blur', () => {
    if (!armed) return;
    armed = false;
    remove.textContent = 'Remove';
  });
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(remove);

  body.append(grid, words, actions);
  return fold.card;
}

/** Newest first: what it just remembered is what someone comes here to check. */
function newestFirst(fields: CustomField[]): CustomField[] {
  return fields
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (b.f.createdAt ?? 0) - (a.f.createdAt ?? 0) || a.i - b.i)
    .map(({ f }) => f);
}

async function renderCustomFields(): Promise<void> {
  const [profile, lessons] = await Promise.all([getProfile(), getLessons()]);
  const fields = newestFirst(profile.customFields ?? []);
  const found = new Set(answerHits(profile, lessons, listViews.custom.query));
  const page = pageView('custom', fields.filter((f) => found.has(f)), fields.length);
  bulkBars.custom?.draw(profile, lessons);
  // A search opens every card it found, as on Also asked as.
  const searching = !!listViews.custom.query.trim();
  $('custom-fields').replaceChildren(...page.map((f) => customCard(f, lessons, searching || openCards.has(f.id))));
  $('custom-empty').hidden = fields.length > 0;
  setSegCount('seg-n-answers', fields.length);
}

function initCustomFields(): Promise<void> {
  attachHelp($('custom-heading'), CONCEPT_HELP.customFields);
  initListView('custom', renderCustomFields);
  const question = $<HTMLInputElement>('answer-question');
  const kind = $<HTMLSelectElement>('answer-kind');
  const status = $('custom-status');
  kind.replaceChildren(...kindOptions());
  let box = answerControl('text', '');
  // What was typed, kept while a kind that cannot show it (Yes / No) is looked at.
  let typed = '';
  $('answer-value').append(box);
  const drawBox = () => {
    const next = answerControl(kind.value as CustomFieldKind, typed);
    box.replaceWith(next);
    box = next;
  };
  kind.addEventListener('change', () => {
    typed = box.value || typed;
    drawBox();
  });

  $('answer-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = question.value.trim();
    const value = box.value.trim();
    if (!label) return askFor(status, 'question', question);
    const profile = await getProfile();
    const have = answerFor(profile, label);
    if (have) {
      // What was typed stays: the answer may belong on the card that is there.
      setStatus(status, alreadyAnsweredText(have.label), 'err');
      await showCard('custom', have.id, newestFirst(profile.customFields ?? []).indexOf(have));
      document.querySelector<HTMLElement>(`.custom-card[data-field="${have.id}"] .fold-head`)?.focus();
      return;
    }
    if (!value) return askFor(status, 'answer', box);
    const field = newCustomField(label, kind.value as CustomFieldKind, value);
    // Cleared before the write: a second press has nothing to add twice.
    question.value = '';
    kind.value = 'text';
    typed = '';
    drawBox();
    await mutateProfile((p) => ({ ...p, customFields: [...(p.customFields ?? []), field] }));
    await showCard('custom', field.id, 0);
    setStatus(status, addedToListText([label], 'this answer'), 'ok');
    question.focus();
  });
  return renderCustomFields();
}

/* ---------------- Won't fill ---------------- */

/**
 * The questions set aside — a box the user emptied after it was filled, or a
 * learning they undid — newest first, each with the one way back: Fill again.
 */
async function renderWontFill(): Promise<void> {
  const [profile, stored] = await Promise.all([getProfile(), getLessons()]);
  const all = wontFillHits(stored, '');
  $('wontfill-empty').hidden = all.length > 0;
  setSegCount('seg-n-wontfill', all.length);
  const hits = wontFillHits(stored, listViews.wontfill.query).sort((a, b) => b.createdAt - a.createdAt);
  const lessons = pageView('wontfill', hits, all.length);
  bulkBars.wontfill?.draw(profile, stored);
  const box = $('wontfill-list');
  if (!lessons.length) { box.replaceChildren(); return; }
  const group = document.createElement('div');
  group.className = 'learned-group';
  group.append(...lessons.map((lesson) => {
    const row = document.createElement('div');
    row.className = 'learned-row';
    const text = document.createElement('div');
    text.className = 'learned-text';
    const q = document.createElement('span');
    q.className = 'learned-q';
    q.textContent = `“${lesson.label}”`;
    const meta = document.createElement('small');
    // A question pinned to its site already names it — "on site.com only".
    meta.textContent = [
      lesson.taughtOn && !lesson.signature.host ? `set aside on ${lesson.taughtOn}` : undefined,
      lessonNote(lesson),
    ].filter(Boolean).join(' · ');
    text.append(q, meta);
    const again = document.createElement('button');
    again.className = 'btn-ghost learned-remove';
    again.textContent = 'Fill again';
    again.setAttribute('aria-label', `Fill “${lesson.label}” again`);
    again.addEventListener('click', () => void forgetLesson(lesson.id));
    row.append(text, again);
    return row;
  }));
  box.replaceChildren(group);
}

function initWontFill(): Promise<void> {
  attachHelp($('wontfill-heading'), CONCEPT_HELP.learning);
  initListView('wontfill', renderWontFill);
  return renderWontFill();
}

/* ---------------- The two documents ---------------- */

/** One live preview URL per document; see `previewDoc`. */
const previewUrls = new Map<DocKind, string>();
addEventListener('pagehide', () => {
  for (const url of previewUrls.values()) URL.revokeObjectURL(url);
  previewUrls.clear();
});

/**
 * Open the stored document in a tab, as the type `previewType` allows — never the
 * stored type (see `docPreview.ts`). The URL lives until the next preview of the
 * same document or until this page goes: revoked at once, a reload of the preview
 * tab would find nothing.
 */
async function previewDoc(kind: DocKind): Promise<void> {
  const doc = await getDoc(kind);
  const type = doc && previewType(doc);
  if (!doc || !type) return;
  const old = previewUrls.get(kind);
  if (old) URL.revokeObjectURL(old);
  const url = URL.createObjectURL(new Blob([doc.data], { type }));
  previewUrls.set(kind, url);
  window.open(url, '_blank', 'noopener');
}

/** Save the stored document under its own name — the same anchor download as the backup export. */
async function downloadDoc(kind: DocKind): Promise<void> {
  const doc = await getDoc(kind);
  if (!doc) return;
  const href = URL.createObjectURL(new Blob([doc.data], { type: doc.type || 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = doc.name;
  a.click();
  URL.revokeObjectURL(href);
}

/**
 * A stored document's row: the picker, what is held, Preview · Download, and
 * Remove. One function for both, so the CV and the cover-letter upload cannot
 * drift apart. Preview and Download read the file when pressed, so a document that
 * arrived by sync since the page loaded is the one opened.
 */
function initDoc(kind: DocKind, ids: {
  input: string; pick: string; current: string; clear: string; preview: string; download: string;
}): Promise<void> {
  const input = $<HTMLInputElement>(ids.input);
  const pick = $(ids.pick);
  const current = $(ids.current);
  const preview = $<HTMLButtonElement>(ids.preview);
  const download = $<HTMLButtonElement>(ids.download);
  const clear = $<HTMLButtonElement>(ids.clear);
  const show = async () => {
    const doc = await getDoc(kind);
    // The date says which version this is — the one point of a CV that gets
    // re-uploaded every few weeks. Older files with no date simply have none.
    const uploaded = doc?.uploadedAt ? ` · uploaded ${formatDay(doc.uploadedAt)}` : '';
    current.textContent = doc
      ? `Current: ${doc.name} (${Math.round(doc.data.byteLength / 1024)} KB)${uploaded}`
      : 'None stored.';
    current.classList.toggle('none', !doc);
    // What the picker does now: put a file there, or put another in its place.
    pick.textContent = doc ? 'Replace file' : 'Choose file';
    // Nothing held, nothing to open, save or take away.
    download.hidden = !doc;
    clear.hidden = !doc;
    // A Word file cannot be shown in a tab; it can still be downloaded.
    preview.hidden = !doc || !previewType(doc);
  };
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    await setDoc(kind, file);
    await show();
  });
  clear.addEventListener('click', async () => {
    await clearDoc(kind);
    input.value = '';
    await show();
  });
  preview.addEventListener('click', () => void previewDoc(kind));
  download.addEventListener('click', () => void downloadDoc(kind));
  return show();
}

async function initCv(): Promise<void> {
  await initDoc('resume', {
    input: 'cv-input', pick: 'cv-pick', current: 'cv-current', clear: 'clear-cv',
    preview: 'preview-cv', download: 'download-cv',
  });
}

/** Text *and* file — see `CONCEPT_HELP.coverLetter` for why both are offered. */
async function initCoverLetter(): Promise<void> {
  const text = $<HTMLTextAreaElement>('cover-text');
  text.dataset.field = 'coverLetter';
  text.value = (await getProfile()).values.coverLetter ?? '';

  const section = $('cover-section');
  attachHelp(section.querySelector('h2')!, CONCEPT_HELP.coverLetter);
  section.querySelector('.hint')!.textContent = CONCEPT_HELP.coverLetter.short ?? '';

  bindSavebar(text, $('cover-savebar'), () => saveValues([text]));
  await initDoc('coverLetter', {
    input: 'cover-input', pick: 'cover-pick', current: 'cover-current', clear: 'clear-cover',
    preview: 'preview-cover', download: 'download-cover',
  });
}

/* ---------------- Inline help ---------------- */

/**
 * Attaches a `?` to a control's label, disclosing that setting's explanation
 * directly beneath it. The catalog is the copy; this only decides where it goes.
 */
function attachHelp(
  anchor: HTMLElement,
  entry: HelpEntry,
  /**
   * Where the panel goes. A sibling of the anchor by default — but a `.setrow`
   * lives in a `repeat(auto-fit, …)` grid, and a panel inserted *after* one is a
   * new grid item: pressing a `?` on the first setting shunted every following
   * row into a different column. Those callers place it inside the row instead,
   * so the row grows and nothing else moves.
   */
  place: (panel: HTMLElement) => void = (panel) => anchor.after(panel),
): void {
  let panel: HTMLElement | undefined;
  trailHelp(anchor, helpButton(entry.title, false, (open) => {
    panel?.remove();
    panel = undefined;
    if (open) {
      panel = helpPanel(entry);
      place(panel);
    }
  }));
}

/**
 * Each settings row gets the catalog's one-line `short` as its caption and the full
 * entry behind a `?`. The reference captions every settings row, and writing those
 * lines into the HTML meant the row and the `?` beside it could disagree — which
 * they had already started to. The `?` is anchored in the title so it sits inline
 * with it; the panel opens below the whole row, past the caption.
 *
 * Module scope rather than inside `initSettings`, because the Sync section renders
 * its row the same way and a second copy is how the two would drift.
 */
function attachRowHelp(control: HTMLElement, entry: HelpEntry): void {
  const row = control.closest('.setrow') as HTMLElement;
  const text = row.querySelector('.setrow-text') as HTMLElement;
  // The title is the catalog's, so the row, its `?` panel and the Sync tab's
  // "What syncs" list all name the setting the same way. It was written out in
  // options.html as well, and the two copies had started to differ.
  const title = text.querySelector('h5');
  if (title) title.textContent = entry.title;
  // The `?` lands on the title's last word (`trailHelp` reaches into the `h5`),
  // so a title that wraps on a phone carries it to its last line. Beside the `h5`,
  // as a flex sibling, it sat at the block's far edge, centred between two lines.
  attachHelp(text, entry, (panel) => {
    panel.classList.add('setrow-help');
    row.append(panel);
  });
  if (entry.short) {
    // A span, not a <p>: this used to live inside the text block, half of which
    // are the control's own <label> and take phrasing content only.
    const caption = document.createElement('span');
    caption.className = 'setrow-caption';
    caption.textContent = entry.short;
    // A *sibling* of the text block, and the last thing in the row. Inside the
    // block it made that block two lines tall, and `align-items: center` then
    // centred the toggle against both — so every switch on this page sat half a
    // line below the title it belongs to. Last, not straight after the text: its
    // `flex: 1 0 100%` starts a new line, which between the title and the control
    // would have taken the control down with it. The lazily-built `?` panel is
    // appended to the row too, so it still opens beneath this.
    row.append(caption);
  }
}

/** The Help tab. Static content, all of it from the catalog. */
function initHelp(): void {
  const flow = [
    'You save your details and your CV once, on the Profile tab.',
    'You open a job posting — by hand, or from the queue.',
    'Every input on the page goes past the extension. What it recognises is filled and '
      + 'outlined in clay; what it only suspects is outlined yellow; what it does not know you '
      + 'answer yourself. The pill in the corner says it is on.',
    'More fields appearing — a form opening, the next page of one — are filled as they appear.',
    'When you answer a question yourself, the answer is remembered — the pill says so, with '
      + 'an Undo — and the next form that asks the same question, on any site, gets it.',
    'You check the page and press the site’s own Submit button. Then close the tab: on a '
      + 'queue tab that finishes the posting and opens the next.',
  ];
  $('help-flow').replaceChildren(...flow.map((text) => {
    const li = document.createElement('li');
    li.append(...richText(text));
    return li;
  }));

  const concepts: Array<keyof typeof CONCEPT_HELP> = [
    'howItWorks', 'neverSubmits', 'learning', 'fieldMenu', 'customFields', 'phoneParts', 'latinNames', 'dots',
    'leftAlone', 'sessions', 'batches', 'queuePill', 'done', 'syncClient',
  ];
  $('help-concepts').replaceChildren(...concepts.map((key) => helpPanel(CONCEPT_HELP[key])));

  // Written here rather than in the catalog: these are symptoms, not settings,
  // and each one is a pointer at the entry that explains the cause.
  const trouble: HelpEntry[] = [
    {
      title: 'Nothing was filled at all',
      body: 'Check the switch in the popup is on, and that your details are on the Profile '
        + 'tab. A page with a password box on its form is left alone on purpose — that is a '
        + 'login or a sign-up. Otherwise press Fill in the popup: it fills the page whatever '
        + 'the switch says.',
    },
    {
      title: 'A question stayed grey',
      body: 'Nothing recognised it. Answer it yourself and leave the box: the answer is '
        + 'remembered, and every site asking it the same way is filled from then on. Long text '
        + 'and tick boxes are the exception — those are never kept.',
    },
    {
      title: 'It filled a box with the wrong thing',
      body: 'Type the right answer over it. If it is another of your details, the question is '
        + 'linked to that one; if it is something else, that question gets your answer from '
        + 'then on — your saved detail is not changed. To stop it filling the box at all, empty '
        + 'it. Every question and the answer it gets is listed under Profile, where any of it '
        + 'can be removed.',
    },
    {
      title: 'A field is not filled at all',
      body: 'Some fields are drawn in ways the extension cannot read as a question — a custom '
        + 'drop-down, a box hidden behind a button. Fill those yourself; nothing about them is '
        + 'learned.',
    },
    {
      title: 'The queue opened far too many tabs',
      body: 'Lower “Tabs at once” on the Queue tab. A session keeps that many postings '
        + 'open and opens the next as you close each one; on a phone use 1–2.',
    },
  ];
  $('help-trouble').replaceChildren(...trouble.map(helpPanel));

  renderSyncGuide();
  renderFeedback();
}

/**
 * Copy a read-only field's value, saying so in `statusEl` either way. The
 * clipboard refuses when the document is not focused — trivially the case with
 * devtools open — and an unhandled rejection left the user with no message at
 * all beside a field that had not been copied. The redirect URI is the one value
 * sync setup cannot proceed without, so a failure has to say so and select the
 * field for copying by hand.
 */
async function copyField(field: HTMLInputElement, statusEl: HTMLElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(field.value);
    setStatus(statusEl, 'Copied — paste it into the OAuth client in Google Cloud', 'ok');
  } catch {
    field.select();
    setStatus(statusEl, 'Could not reach the clipboard — the address is selected, copy it with ⌘/Ctrl+C', 'err');
  }
}

/**
 * Help → Setting up sync: the numbered guide and the errors Google shows when a
 * step went wrong. The step that creates the client carries this browser's own
 * redirect URI, because that one value is derived from the extension ID and is
 * the one most often pasted into the wrong box.
 */
function renderSyncGuide(): void {
  $('sync-guide-steps').replaceChildren(...SYNC_SETUP_STEPS.map(guideStep));
  $('sync-guide-trouble').replaceChildren(...SYNC_TROUBLESHOOTING.map(helpPanel));
}

function guideStep(step: GuideStep, i: number): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'guide-step';

  const num = document.createElement('span');
  num.className = 'guide-num';
  num.setAttribute('aria-hidden', 'true');
  num.textContent = String(i + 1);

  const content = document.createElement('div');
  content.className = 'guide-content';
  const title = document.createElement('b');
  title.className = 'guide-title';
  title.textContent = step.title;
  const body = document.createElement('p');
  body.className = 'guide-body';
  body.append(...richText(step.body));
  content.append(title, body);

  if (step.showsRedirectUri) {
    const box = document.createElement('div');
    box.className = 'guide-uri';
    const field = document.createElement('input');
    field.type = 'text';
    field.readOnly = true;
    field.id = 'sync-guide-uri';
    field.value = chrome.identity.getRedirectURL();
    field.setAttribute('aria-label', 'This browser\u2019s redirect URI');
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn';
    copy.textContent = 'Copy';
    const status = document.createElement('p');
    status.className = 'status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    copy.onclick = () => copyField(field, status);
    box.append(field, copy);
    content.append(box, status);
  }

  if (step.link) {
    const a = document.createElement('a');
    a.className = 'btn guide-link';
    a.href = step.link.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = `${step.link.label} ↗`;
    content.append(a);
  }

  li.append(num, content);
  return li;
}

/**
 * Help → Feedback: a card for each kind, whose buttons are plain links to a draft
 * (`shared/feedback.ts`). The line of details every draft carries is shown under
 * them, so nothing goes along that the user has not seen.
 */
function renderFeedback(): void {
  const environment = environmentLine({
    version: chrome.runtime.getManifest().version,
    ...readEnvironment(navigator as AgentSource),
  });
  $('feedback-environment').textContent = environment;
  $('feedback-email').textContent = FEEDBACK_EMAIL;
  $<HTMLAnchorElement>('feedback-repo').href = REPO_URL;

  $('feedback-kinds').replaceChildren(...FEEDBACK_KINDS.map((kind) => {
    const entry = FEEDBACK_HELP[kind];
    const li = document.createElement('li');
    li.className = 'guide-step';
    const content = document.createElement('div');
    content.className = 'guide-content';
    const title = document.createElement('b');
    title.className = 'guide-title';
    title.textContent = entry.title;
    const body = document.createElement('p');
    body.className = 'guide-body';
    body.append(...richText(entry.body));

    const github = document.createElement('a');
    github.className = 'btn';
    github.href = githubUrl(kind, environment);
    github.target = '_blank';
    github.rel = 'noopener noreferrer';
    github.textContent = 'GitHub ↗';
    github.setAttribute('aria-label', `GitHub: ${entry.title}`);
    // No `target`: the mail app opens over the page, and a new tab would stay blank.
    const email = document.createElement('a');
    email.className = 'btn';
    email.href = mailtoUrl(kind, environment);
    email.textContent = 'Email ↗';
    email.setAttribute('aria-label', `Email: ${entry.title}`);
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(github, email);

    content.append(title, body, actions);
    li.append(content);
    return li;
  }));
}

/* ---------------- Settings ---------------- */

async function initSettings(): Promise<void> {
  const fillAuto = $<HTMLInputElement>('fill-auto');
  const learnTyping = $<HTMLInputElement>('learn-typing');
  const learnTicks = $<HTMLInputElement>('learn-tick-boxes');
  const fieldMenu = $<HTMLInputElement>('offer-field-menu');
  const showPill = $<HTMLInputElement>('show-pill');
  const openCard = $<HTMLInputElement>('open-card-filled');
  const carriesOn = $<HTMLInputElement>('queue-carries-on');

  const settings = await getSettings();
  fillAuto.checked = settings.fillAutomatically;
  learnTyping.checked = settings.learnFromTyping;
  learnTicks.checked = settings.learnTickBoxes;
  fieldMenu.checked = settings.offerFieldMenu;
  showPill.checked = settings.showActivePill;
  openCard.checked = settings.openCardWhenFilled;
  carriesOn.checked = settings.queueCarriesOn;

  const persist = async () => {
    const s = await getSettings();
    await saveSettings({
      ...s,
      fillAutomatically: fillAuto.checked,
      learnFromTyping: learnTyping.checked,
      learnTickBoxes: learnTicks.checked,
      offerFieldMenu: fieldMenu.checked,
      showActivePill: showPill.checked,
      openCardWhenFilled: openCard.checked,
      queueCarriesOn: carriesOn.checked,
    });
    void renderQueue();
    setStatus($('settings-status'), 'Saved', 'ok');
  };

  for (const control of [fillAuto, learnTyping, learnTicks, fieldMenu, showPill, openCard, carriesOn]) {
    control.addEventListener('change', persist);
  }
  // The popup's and the card's switch write the same setting; this row follows them.
  chrome.storage.onChanged.addListener((changes, area) => {
    const next = changes.settings?.newValue as Partial<Settings> | undefined;
    if (area === 'local' && next && typeof next.fillAutomatically === 'boolean') fillAuto.checked = next.fillAutomatically;
  });

  attachRowHelp(fillAuto, SETTINGS_HELP.fillAutomatically);
  attachRowHelp(learnTyping, SETTINGS_HELP.learnFromTyping);
  attachRowHelp(learnTicks, SETTINGS_HELP.learnTickBoxes);
  attachRowHelp(fieldMenu, SETTINGS_HELP.offerFieldMenu);
  attachRowHelp(showPill, SETTINGS_HELP.showActivePill);
  attachRowHelp(openCard, SETTINGS_HELP.openCardWhenFilled);
  attachRowHelp(carriesOn, SETTINGS_HELP.queueCarriesOn);

  // One line under the heading; how the drag, the snapping and the keys work, what
  // the frame stands for and that it is desktop-only, behind its `?`. Two
  // paragraphs of operating instructions above the frame pushed it off the screen.
  $('panels-hint').textContent = SETTINGS_HELP.modalLayout.short ?? '';
  attachHelp($('panels-heading'), SETTINGS_HELP.modalLayout);

  await initModalLayout(settings.modalLayout);
}

/* ---------------- Review-modal size & position ---------------- */

/**
 * A scale model of the user's own viewport, dragged and resized directly.
 *
 * The modal is a floating card over someone else's page, and where it sits is a
 * matter of taste and of screen — there is no correct default. Picking it by
 * trial and error on a live posting means re-running the fill for every nudge, so
 * the choice is made here instead, against a stand-in page.
 *
 * The frame is the user's own screen to scale — not this window: `modelledViewport`
 * takes the display minus the OS bars and minus the browser chrome measured from
 * this very tab, so someone running with a bookmarks bar gets the shorter, wider
 * frame they actually have. Every drag then maps 1:1 onto real CSS pixels and the
 * readout can state them plainly. "Preview at full size" renders the *actual*
 * `FillerModal` over this page — the model is for placing, the preview is for
 * believing.
 */
async function initModalLayout(initial: ModalLayout): Promise<void> {
  const frame = $('sim');
  const card = $('sim-card');
  const grip = $('sim-grip');
  const readout = $('sim-readout-text');
  const limitsSr = $('sim-readout-sr');
  const sizeChip = $('sim-size');
  const guides = {
    top: frame.querySelector<HTMLElement>('.sim-guide.top')!,
    right: frame.querySelector<HTMLElement>('.sim-guide.right')!,
    bottom: frame.querySelector<HTMLElement>('.sim-guide.bottom')!,
    left: frame.querySelector<HTMLElement>('.sim-guide.left')!,
  };

  /**
   * The layout the user chose. Deliberately NOT the layout being displayed: the
   * frame clamps for painting only, and a viewport-driven repaint must never write
   * back — `modal.ts` follows the same rule for the same reason. This panel used to
   * assign the clamped value here, so opening the options window short enough for
   * one repaint permanently shrank a card configured on a big screen.
   */
  let layout = initial;
  let scale = 1;
  let preview: FillerModal | undefined;
  let saveTimer: number | undefined;
  let screenSample: ScreenSample | undefined;

  /**
   * The screen being modelled. Read fresh every time — toggling the bookmarks bar
   * changes the chrome and only fires `resize` — but through `sampleScreen`, which
   * holds the reading still while the window itself is being resized. Otherwise the
   * frame changes shape as the user drags the window edge, which is precisely the
   * one thing this frame is supposed to be telling the truth about.
   */
  const viewport = () => {
    const metrics: ScreenMetrics = {
      availWidth: window.screen?.availWidth ?? window.innerWidth,
      availHeight: window.screen?.availHeight ?? window.innerHeight,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      framed: window.top !== window.self,
    };
    screenSample = sampleScreen(screenSample, metrics);
    return modelledViewport(screenSample);
  };

  /**
   * Every limit chip, built once and only ever shown or hidden — they are
   * rewritten on every `pointermove`, and rebuilding the block each time would
   * throw away and re-create six elements per frame. They flow now rather than
   * holding six reserved cells; `.sim-limits` reserves the one row's height that
   * keeps the buttons below from moving. See options.css.
   */
  const chips = new Map(ALL_LIMITS.map(({ key, label, tone }) => {
    const el = document.createElement('span');
    el.className = `chip ${tone} is-off`;
    el.textContent = label;
    return [key, el] as const;
  }));
  $('sim-limits').replaceChildren(...chips.values());

  /** The frame stands in for that screen, so it has to have its shape. */
  const measure = () => {
    const width = frame.clientWidth;
    if (!width) return false; // hidden tab panel: nothing to scale against yet
    const vp = viewport();
    const height = `${Math.round(width * (vp.height / vp.width))}px`;
    if (frame.style.height !== height) frame.style.height = height;
    scale = width / vp.width;
    return true;
  };

  /**
   * `from` says which of the two views the change came from. The preview is not
   * re-placed from its own drag: it is already where the pointer put it, and
   * writing back mid-gesture only fights it.
   */
  const paint = (from: 'frame' | 'preview' = 'frame') => {
    if (!scale) return;
    const vp = viewport();
    // Clamped for display only — see `layout` above.
    const shown = clampLayout(layout, vp.width, vp.height);
    card.style.width = `${shown.width * scale}px`;
    card.style.height = `${shown.height * scale}px`;
    card.style.right = `${shown.right * scale}px`;
    card.style.bottom = `${shown.bottom * scale}px`;

    // Which edges have run out of room, on the card and on the screen it is stuck
    // against. Without this a drag that hit a wall looks like one that stopped.
    const limits = layoutLimits(shown, vp.width, vp.height);
    setLimitAttrs(card, limits);
    for (const [side, state] of Object.entries(limits)) {
      guides[side as keyof typeof limits].classList.toggle('on', state === 'screen');
    }
    sizeChip.textContent = `${shown.width} × ${shown.height}`;

    const on = activeLimits(limits);
    for (const [key, el] of chips) el.classList.toggle('is-off', !on.has(key));
    readout.textContent =
      `${shown.width} × ${shown.height} px · ${shown.right} from the right`
      + ` · ${shown.bottom} from the bottom · ${describeScreen(vp)}`;
    // A hidden chip is not announced, and toggling one is not a text change, so the
    // live region carries the words itself. Status is never colour alone.
    limitsSr.textContent = describeLimits(limits).map((l) => l.label).join(', ');
    if (from === 'frame') preview?.place(shown);
  };

  // Debounced: a drag is a stream of pointermoves, and each one would otherwise
  // be a storage write that every open tab hears about.
  const save = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(async () => {
      const s = await getSettings();
      await saveSettings({ ...s, modalLayout: layout });
      setStatus($('settings-status'), 'Saved', 'ok');
    }, 250);
  };

  /**
   * Commit a layout the user actually asked for. This is the only place a clamp is
   * allowed to stick: a drag is a decision, a repaint is not.
   */
  const commit = (next: ModalLayout, from: 'frame' | 'preview' = 'frame') => {
    const vp = viewport();
    layout = clampLayout(next, vp.width, vp.height);
    paint(from);
  };

  /** One pointer gesture, snapped on the way so "flush" is aimable rather than lucky. */
  const drag = (el: HTMLElement, mode: DragMode) => {
    el.addEventListener('pointerdown', (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const vp0 = viewport();
      // From what is on screen, not from what is stored: if the stored card is
      // bigger than this screen it is being *shown* clamped, and a drag that
      // started from the stored numbers would jump on the first pixel of movement.
      const start = { x: e.clientX, y: e.clientY, ...clampLayout(layout, vp0.width, vp0.height) };
      el.setPointerCapture(e.pointerId);
      frame.classList.add('is-dragging');

      const onMove = (ev: PointerEvent) => {
        const vp = viewport();
        const dx = (ev.clientX - start.x) / scale;
        const dy = (ev.clientY - start.y) / scale;
        commit(snapLayout(nudgeLayout(start, mode, dx, dy), vp.width, vp.height, mode));
      };
      const onUp = (ev: PointerEvent) => {
        el.releasePointerCapture(ev.pointerId);
        el.removeEventListener('pointermove', onMove);
        frame.classList.remove('is-dragging');
        save();
      };

      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp, { once: true });
      el.addEventListener('pointercancel', onUp, { once: true });
    });
  };

  /**
   * The same gestures from the keyboard. The card was `role="application"` with no
   * keyboard path at all; now each handle *is* the mode, so arrows need no modifier
   * to mean different things — Shift only changes the step. No snapping here: the
   * reason to reach for the keys is to place a pixel exactly.
   */
  const keys = (el: HTMLElement, mode: DragMode) => {
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    el.addEventListener('keydown', (e: KeyboardEvent) => {
      const d = deltas[e.key];
      if (!d) return;
      e.preventDefault();   // the panel would otherwise scroll under the card
      e.stopPropagation();  // a handle's arrows must not also move the card
      const step = e.shiftKey ? 10 : 1;
      commit(nudgeLayout(layout, mode, d[0] * step, d[1] * step));
      save();
    });
  };

  const handles: [HTMLElement, DragMode][] = [
    [card, 'move'],
    [grip, 'resize'],
    [$('sim-edge-x'), 'resize-x'],
    [$('sim-edge-y'), 'resize-y'],
  ];
  for (const [el, mode] of handles) {
    drag(el, mode);
    keys(el, mode);
  }

  /**
   * The preview is the same control, at 1:1 — so it binds both ways. The frame
   * already drives it (`paint` re-renders it on every nudge); these two callbacks
   * are the return leg: dragging the real card moves the model and saves, and its
   * close button closes it here rather than doing nothing, which is what a dead
   * `onClose` amounted to. Without the return leg the two disagree the moment the
   * preview is touched, and the preview is the one the user believes.
   */
  const previewButton = $<HTMLButtonElement>('sim-preview');
  const closePreview = () => {
    preview?.destroy();
    preview = undefined;
    previewButton.textContent = 'Preview at full size';
    previewButton.setAttribute('aria-pressed', 'false');
  };

  previewButton.addEventListener('click', () => {
    if (preview) return closePreview();
    preview = new FillerModal({
      ...PREVIEW_CALLBACKS,
      onClose: closePreview,
      // Live while it moves, saved when it lands — the same split the modal makes
      // between reporting and persisting.
      onLayoutPreview: (l) => commit(l, 'preview'),
      onLayoutChange: (l) => { commit(l, 'preview'); save(); },
    });
    const vp = viewport();
    preview.render(previewData(clampLayout(layout, vp.width, vp.height)));
    previewButton.textContent = 'Close preview';
    previewButton.setAttribute('aria-pressed', 'true');
  });

  $('sim-reset').addEventListener('click', () => {
    layout = DEFAULT_MODAL_LAYOUT;
    paint();
    save();
  });

  // The Settings panel is `hidden` until its tab is selected, and a hidden
  // element has no width to scale against — measuring at boot yields a frame one
  // pixel tall. A ResizeObserver covers every way it can gain a size (tab click,
  // a `#settings` deep link, the window changing) without having to enumerate
  // them; the window listener is still needed because `scale` also depends on
  // the viewport, which can change while the frame's own width does not.
  new ResizeObserver(() => { if (measure()) paint(); }).observe(frame);
  window.addEventListener('resize', () => { if (measure()) paint(); });
  measure();
  paint();
}

/**
 * Name the screen being modelled, with the arithmetic showing. A user who has just
 * turned their bookmarks bar on should be able to see where the missing pixels
 * went rather than wonder why the frame changed shape.
 */
function describeScreen(vp: ModelledViewport): string {
  if (vp.source === 'reference') {
    return `on a modelled ${vp.width} × ${vp.height} desktop screen`;
  }
  const chrome = vp.chromeMeasured
    ? `${vp.chromeHeight}px of browser chrome`
    : `about ${vp.chromeHeight}px of browser chrome, estimated`;
  return `on your ${vp.width + vp.chromeWidth} × ${vp.height + vp.chromeHeight} screen,`
    + ` ${vp.width} × ${vp.height} visible (${chrome})`;
}

/** The preview modal is a mannequin: its buttons must not do anything real. */
const PREVIEW_CALLBACKS: ModalCallbacks = {
  onRerun: () => {}, onNext: () => {}, onToggle: () => {}, onClose: () => {},
};

function previewData(layout: ModalLayout): ModalData {
  return {
    siteName: 'Example Careers',
    // A sample report, so the header shows its status dot and the rows have
    // something to say: the preview is meant to answer "does this size work", and
    // an empty report would hide the chrome most likely to be clipped by a bad one.
    matches: [
      {
        id: 'p1', question: 'Full name', kind: 'text', field: 'fullName', fieldLabel: 'Full name',
        source: 'heuristic', confidence: 'high', filled: true, required: false, valueToFill: 'Ada Lovelace',
      },
      {
        id: 'p2', question: 'Where are you based?', kind: 'text',
        source: 'none', confidence: 'none', filled: false, required: false,
      },
    ],
    on: true,
    layout,
  };
}

/* ---------------- URL import ---------------- */

/** The links the last "Add to queue" added — what the line's Undo takes out. */
let lastAdded: string[] = [];
/**
 * Add to's choice on this visit to the page: a batch picked there, New batch picked
 * there, or the batch an add began. Undefined: none yet — Add to follows the rule
 * (`shownAddTarget`: today's batch, else a new one). Never stored: a reload, or the
 * next visit, starts from the rule again.
 */
let addPick: AddTarget | undefined;
/**
 * What the last add did to Add to: the choice it replaced, when that add began a
 * new batch and Add to moved onto it. Undo puts it back. `false`: it moved nothing.
 */
let lastAddedTarget: { prev: AddTarget | undefined } | false = false;

/**
 * How long the "Added N links" line and its Undo stay. Longer than the status
 * line's 3s — there is a decision to make — and the clock stops while the pointer
 * is on the line or focus is in it, so the Undo never goes from under the hand
 * reaching for it.
 */
const ADD_RESULT_MS = 10_000;

/**
 * A result line with an Undo — "Added 10 links", "Removed 42 postings": shown for
 * `ADD_RESULT_MS`, with the clock stopped while the pointer is on the line or focus
 * is in it, and started again in full once both have left. `onExpire` runs when
 * the clock runs out: the action then stands.
 */
function holdableResult(el: HTMLElement, onExpire: () => void): { arm(): void; stop(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const arm = () => {
    stop();
    timer = setTimeout(onExpire, ADD_RESULT_MS);
  };
  const release = () => {
    if (el.hidden || el.matches(':hover') || el.contains(document.activeElement)) return;
    arm();
  };
  el.addEventListener('pointerenter', stop);
  el.addEventListener('focusin', stop);
  el.addEventListener('pointerleave', release);
  el.addEventListener('focusout', () => setTimeout(release));
  return { arm, stop };
}

let addResultClock: { arm(): void; stop(): void } | undefined;

/**
 * One press: pick the links out of the paste and queue the new ones, then say
 * how many on the line beside the button, with an Undo, for `ADD_RESULT_MS`.
 * Nothing found, or nothing new, is said on the status line instead — there is
 * nothing to undo.
 */
async function addFromPaste(): Promise<void> {
  const textarea = $<HTMLTextAreaElement>('urls-paste');
  const found = extractUrls(textarea.value);
  if (found.length === 0) {
    setStatus($('extract-status'), 'No links found in that text', 'err');
    return;
  }
  // Into the batch Add to shows: a new one (its id is now), or the one shown there.
  // The screen — what the user sees is what they are pressing Add on.
  const shownTarget = $<HTMLSelectElement>('add-target').value;
  const picked = shownTarget === 'new' ? undefined : Number(shownTarget);
  const current = await getJobUrls();
  // A batch that finished meanwhile is a new batch.
  const target: AddTarget = resolveAddTarget(picked, current);
  const now = Date.now();
  const batch = batchForAdd(target, now);
  let added: string[] = [];
  let ids: number[] = [];
  await mutateJobUrls((list) => {
    const res = addUrls(list, found, now, batch);
    added = res.addedUrls;
    ids = batchSummaries(res.list).map((b) => b.id);
    return res.list;
  });
  // A new batch began: the next adds on this page join it.
  lastAddedTarget = false;
  if (target === 'new' && added.length > 0) {
    lastAddedTarget = { prev: addPick };
    addPick = batch;
  }
  const into = target === 'new' ? NEW_BATCH_TEXT : batchName(batch, ids);
  const text = addedText(added.length, found.length - added.length, into);
  textarea.value = '';
  hideAddResult();
  shownCount = PAGE_SIZE;
  await renderQueue();
  if (added.length === 0) {
    setStatus($('extract-status'), text.title, 'ok');
    return;
  }
  lastAdded = added;
  $('add-result-text').textContent = text.detail ? `${text.title}. ${text.detail}` : text.title;
  $('add-result').hidden = false;
  addResultClock?.arm();
}

/**
 * Take the last add back out: a tombstone per link, as any removal is, so the
 * other browser removes them too if a sync ran in between — and pasting the same
 * links again adds them again (`addUrls` revives a tombstone).
 */
async function undoAdd(): Promise<void> {
  const urls = lastAdded;
  const moved = lastAddedTarget;
  lastAdded = [];
  lastAddedTarget = false;
  hideAddResult();
  if (urls.length === 0) return;
  await mutateJobUrls((list) => deleteUrls(list, urls));
  // The batch that add began is empty again: Add to goes back where it was.
  if (moved) addPick = moved.prev;
  await renderQueue();
  setStatus($('extract-status'), `Took ${urls.length === 1 ? 'that link' : `those ${urls.length} links`} back out`, 'ok');
}

/** Take down the result line; its Undo and its clock go with it. */
function hideAddResult(): void {
  addResultClock?.stop();
  $('add-result').hidden = true;
  $('add-result-text').textContent = '';
}

/* ---------------- Queue ---------------- */

/** The Postings filters, in module state: the list redraws on every storage change. */
let postingsFilter: PostingsFilter = { ...EMPTY_FILTER };
/** Rows the user ticked, by URL — kept through filter changes and redraws; an action clears those it took. */
const ticked = new Set<string>();
/** The latest list drawn, so a tick redraws the bar without a read. */
let postingsList: JobUrlEntry[] = [];
/** Where the stale line falls: the batch the latest queue ran (`jobView`). 0: none has. */
let staleLine = 0;
/** The batches as the last `renderQueue` saw them, newest first. */
let batchList: BatchSummary[] = [];
/** How many rows are drawn: ten, then up to `MORE_POSTINGS` for each Show more. */
let shownCount = PAGE_SIZE;
const MORE_POSTINGS = 100;

const fmtDate = (ts?: number): string => formatDay(ts);

/** Host + a trimmed path — a full wrapped URL made every row a different height. */
function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const tail = `${u.pathname}${u.search}`.replace(/\/$/, '');
    return tail && tail !== '/' ? `${u.host}${tail}` : u.host;
  } catch {
    return url;
  }
}

/** A batch's short name, told apart from the others in the list. */
function nameOfBatch(id: number): string {
  return batchName(id, batchList.map((b) => b.id));
}

/**
 * A posting's small line: its days, and why a stale one is apart. The row carries
 * no tag — the filters above say which view it is in.
 */
function postingInfo(entry: JobUrlEntry, day: (ts: number) => string = fmtDate): string {
  const view = jobView(entry, staleLine);
  const doneAt = entry.status === 'done' ? finishedAt(entry) : undefined;
  return postingLine({
    added: day(lastAddedAt(entry)),
    done: doneAt ? day(doneAt) : undefined,
    stale: view === 'stale',
    // A status from a newer peer, arriving by sync, is named as it came.
    other: view ? undefined : entry.status,
  });
}

/** The batch a queue is running now; undefined while idle. */
function runningBatch(): number | undefined {
  return session?.active ? session.batch : undefined;
}

/**
 * What an action would take now: the ticked postings the filters show, drawn or not
 * — the waiting ones to open or mark done, all of them to remove. The one place the
 * filters and the ticks become postings, for the counts, the question and the press.
 * Open leaves out the batch a queue is running: the queue opens those (`openAllUrls`).
 */
function postingsTargets(action: PostingsAction, list: JobUrlEntry[]): string[] {
  const chosen = tickedPostings(visibleEntries(list), ticked);
  switch (action) {
    case 'open': return openAllUrls(chosen, postingsFilter.batch, runningBatch());
    case 'done': return chosen.filter((e) => e.status === 'new').map((e) => e.url);
    case 'remove': return chosen.map((e) => e.url);
  }
}

/** What the bar's dropdown says; Open again after every action, so Remove is never left armed. */
let postingsAction: PostingsAction = 'open';
/** Whether the bar is asking about it. */
let postingsAsking = false;
/** What a confirm says besides the count, as `drawQueue` last read it. */
let confirmContext: PostingsConfirmContext = { syncOn: false };
/** What the last action did — what its Undo takes back. */
let lastPostings: { action: PostingsAction; urls: string[]; since: number; removed?: RemovedPosting[] } | undefined;
let postingsClock: { arm(): void; stop(): void } | undefined;

/**
 * The action bar: the tick box over the list with its count in words, each action
 * with what it would take, and the one button — or, while it asks, the question. A
 * choice at none can still be picked, ahead of the ticks; only the button waits. An
 * open question follows the count, and goes at none.
 */
function renderPostingsBar(list: JobUrlEntry[] = postingsList): void {
  const shown = visibleEntries(list);
  const state = tickState(shown, ticked);
  const tick = $<HTMLInputElement>('postings-tick');
  tick.checked = state === 'all';
  tick.indeterminate = state === 'some';
  tick.disabled = shown.length === 0;
  const words = postingsSummary(shown.length, tickedPostings(shown, ticked).length);
  // Written only when it changes: it is a live region.
  if ($('url-summary').textContent !== words) $('url-summary').textContent = words;

  const counts = Object.fromEntries(
    POSTINGS_ACTIONS.map((a) => [a, postingsTargets(a, list).length]),
  ) as Record<PostingsAction, number>;
  const select = $<HTMLSelectElement>('postings-action');
  fillSelectOnce(select, POSTINGS_ACTIONS.map((a): [string, string] => [a, postingsActionText(a, counts[a])]));
  select.value = postingsAction;

  const n = counts[postingsAction];
  const removes = postingsAction === 'remove';
  const go = $<HTMLButtonElement>('postings-go');
  // On a phone the noun gives way: "Remove 250", beside a choice still readable.
  const [, verb, noun] = /^(.*?)( postings?)?$/.exec(postingsGoText(postingsAction, n))!;
  const tail = document.createElement('span');
  tail.className = 'wide-only';
  tail.textContent = noun ?? '';
  go.replaceChildren(verb, tail);
  go.disabled = n === 0;
  const really = $('postings-really');
  really.textContent = postingsConfirmButton(postingsAction);
  for (const button of [go, really]) {
    button.classList.toggle('btn-primary', !removes);
    button.classList.toggle('btn-danger', removes);
  }

  if (n === 0) postingsAsking = false;
  $('postings-act').hidden = postingsAsking;
  $('postings-confirm').hidden = !postingsAsking;
  $('postings-confirm').classList.toggle('removes', removes);
  $('postings-confirm-label').textContent = postingsAsking ? postingsConfirmText(postingsAction, n, confirmContext) : '';
}

/** A press of the bar's button: it asks first when it should (`asksFirst`), or acts. */
async function pressPostings(): Promise<void> {
  const n = postingsTargets(postingsAction, postingsList).length;
  if (n === 0) return;
  if (!asksFirst(postingsAction, n)) {
    await runPostings();
    return;
  }
  hidePostingsResult();
  postingsAsking = true;
  renderPostingsBar();
  $('postings-cancel').focus();
}

/** Take the question back, the focus going to the button that asked it. */
function cancelPostings(): void {
  postingsAsking = false;
  renderPostingsBar();
  $('postings-go').focus();
}

/**
 * Do it, and say so in the bar with an Undo. Read again on the press: the list may
 * have moved since the draw. Opening hands the tabs to the background, with no queue
 * and no slots; closing one finishes its posting. Removing is a
 * tombstone per posting, in one write. The rows it took are unticked, so a second press
 * cannot take them again.
 */
async function runPostings(): Promise<void> {
  const action = postingsAction;
  postingsAsking = false;
  hidePostingsResult();
  let since = Date.now();
  let urls: string[] = [];
  let removed: RemovedPosting[] | undefined;
  if (action === 'open') {
    urls = postingsTargets(action, await getJobUrls());
    if (urls.length > 0) {
      const resp = await sendBg<{ since?: number }>(MSG.OPEN_URLS, { urls });
      since = resp?.since ?? since;
    }
  } else {
    await mutateJobUrls((list) => {
      urls = postingsTargets(action, list);
      if (action === 'done') return markDone(list, urls, since);
      const taken = new Set(urls);
      removed = list.filter((e) => taken.has(e.url)).map((e) => ({ url: e.url, status: e.status }));
      return deleteUrls(list, urls);
    });
  }
  postingsAction = 'open';
  for (const url of urls) ticked.delete(url);
  if (urls.length === 0) {
    setStatus($('queue-status'), 'Nothing left to take among these postings', 'err');
  } else {
    lastPostings = { action, urls, since, removed };
    $('postings-result-text').textContent = postingsResultText(action, urls.length);
    $('postings-result').hidden = false;
    postingsClock?.arm();
  }
  if (action === 'open') setTimeout(renderQueue, 600);
  await renderQueue();
}

/**
 * The Undo. Opening: the tabs it opened close without finishing anything, and a
 * posting one of them finished is New again. Marking: each is New again. Removing:
 * each is back as it was. All in their place and their batch, and ticked again.
 */
async function undoPostings(): Promise<void> {
  const last = lastPostings;
  hidePostingsResult();
  if (!last) return;
  for (const url of last.urls) ticked.add(url);
  let said = postingsUndoneText(last.action, last.urls.length);
  if (last.action === 'open') {
    const resp = await sendBg<{ closed?: number }>(MSG.UNDO_OPEN, { urls: last.urls, since: last.since });
    said = resp?.closed
      ? postingsUndoneText('open', resp.closed)
      : postingsUndoneText('done', last.urls.length);
  } else if (last.action === 'done') {
    await mutateJobUrls((list) => unfinish(list, last.urls, last.since));
  } else {
    await mutateJobUrls((list) => restoreUrls(list, last.removed ?? []));
  }
  setStatus($('queue-status'), said, 'ok');
  await renderQueue();
}

function hidePostingsResult(): void {
  postingsClock?.stop();
  lastPostings = undefined;
  $('postings-result').hidden = true;
  $('postings-result-text').textContent = '';
  $('queue-status').textContent = '';
}

/** A count, drawn as the page's soft badge (`.cf-count`). */
function countBadge(n: number): HTMLElement {
  const badge = document.createElement('span');
  badge.className = 'cf-count';
  badge.textContent = String(n);
  return badge;
}

function renderStats(s: JobUrlStats): void {
  const cards: Array<[string, number, string]> = [
    ['Total', s.total, 'total'],
    [JOB_VIEW_LABELS.new, s.new, 'new'],
    [JOB_VIEW_LABELS.done, s.done, 'done'],
  ];
  if (staleLine > 0) cards.push([JOB_VIEW_LABELS.stale, s.stale, 'stale none']);
  $('url-stats').replaceChildren(...cards.map(([k, n, cls]) => {
    const card = document.createElement('div');
    card.className = `cf-stat ${cls}`.trim();
    const num = document.createElement('div');
    num.className = 'cf-stat-n';
    num.textContent = String(n);
    const key = document.createElement('div');
    key.className = 'cf-stat-k';
    key.textContent = k;
    card.append(num, key);
    return card;
  }));
}

/** What the Batch lists are drawn against: the running batch and the stale line. */
function batchContext(): BatchStateContext {
  return { running: session?.active ? session.batch : undefined, staleLine };
}

/** A select's option, or a labelled group of them. */
type SelectItem = [string, string] | { group: string; options: Array<[string, string]> };

/** Replace a select's options only when they changed (an open list stays open). */
function fillSelectOnce(select: HTMLSelectElement, items: SelectItem[]): void {
  const shape = JSON.stringify(items);
  if (select.dataset.shape === shape) return;
  select.dataset.shape = shape;
  const option = ([value, label]: [string, string]) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    return opt;
  };
  select.replaceChildren(...items.map((item) => {
    if (Array.isArray(item)) return option(item);
    const group = document.createElement('optgroup');
    group.label = item.group;
    group.append(...item.options.map(option));
    return group;
  }));
}

/**
 * Add to: New batch, then every batch with a posting waiting, newest first — what
 * the next press of Add joins (`shownAddTarget`: this visit's choice, else today's
 * batch, else New batch; a batch that has finished or emptied reads as New batch).
 * Names are told apart against every batch.
 *
 * The value is put back after every rebuild: a label carries its link count, so the
 * options are rebuilt on any add, and a rebuilt select shows its first option. In
 * the select, what is on screen stands; elsewhere, the page's choice or the rule.
 */
function renderAddTarget(list: JobUrlEntry[]): void {
  const select = $<HTMLSelectElement>('add-target');
  const shown = select.value;
  fillSelectOnce(select, [
    ['new', NEW_BATCH_TEXT],
    ...addableBatches(list).map((b): [string, string] => [String(b.id), batchAddText(b, nameOfBatch(b.id))]),
  ]);
  const want = document.activeElement === select
    ? shown
    : String(shownAddTarget(addPick, list, Date.now()));
  select.value = want;
  if (select.value !== want) select.value = 'new';
}

function visibleEntries(list: JobUrlEntry[]): JobUrlEntry[] {
  // Removed postings stay in the database as tombstones so a sync cannot
  // resurrect them (see jobUrls.deleteUrl); they are never shown. Newest first:
  // the links just added are the ones being looked for. Sorted here, not in
  // storage — sync re-sorts the stored list by URL.
  return filterPostings(list, postingsFilter, staleLine);
}

/** The Queue view's draw in flight, and whether a call came in during it. */
let queueDraw: Promise<void> | undefined;
let queueAgain = false;

/**
 * Redraw the Queue view — one draw at a time. Every storage change calls this, and
 * a draw reads storage, then waits on the background, then paints: run side by side,
 * one that read before a write could paint after one that read after it, putting a
 * stale Add to back on screen. A call during a draw runs one more draw after it, so
 * what is painted last was read after the last change, and every caller's promise
 * settles after a draw that began after its call.
 */
function renderQueue(): Promise<void> {
  queueAgain = true;
  queueDraw ??= (async () => {
    try {
      while (queueAgain) {
        queueAgain = false;
        try {
          await drawQueue();
        } catch (err) {
          console.error('Queue view: draw failed', err);
        }
      }
    } finally {
      queueDraw = undefined;
    }
  })();
  return queueDraw;
}

async function drawQueue(): Promise<void> {
  const [list, settings, choices] = await Promise.all([getJobUrls(), getSettings(), getQueueChoices()]);
  staleLine = choices.runBatch ?? 0;
  confirmContext = { syncOn: settings.syncEnabled };
  postingsList = list;
  batchList = batchSummaries(list);
  renderStats(jobUrlStats(list, staleLine));
  // The session first: the Batch lists put the batch it is running first.
  await renderSession(list);
  renderFilters(list);
  $('url-reset').hidden = !filterIsSet(postingsFilter);
  renderPostingsBar(list);
  renderAddTarget(list);

  const { page, left } = pageOf(visibleEntries(list), shownCount);
  const ul = $('urls-list');
  const place = focusedRowControl(ul);

  if (page.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    // Which of the two it is turns on whether anything is *there*, not on how
    // long the stored list is: removed postings stay as tombstones, so after
    // removing them all the raw list is still full and this read "Nothing matches this
    // filter." to someone who had not set one.
    empty.textContent = visibleUrls(list).length === 0
      ? 'No postings yet — paste some links under “Add to the queue”.'
      : 'Nothing matches these filters.';
    ul.replaceChildren(empty);
  } else {
    ul.replaceChildren(...page.map(urlRow));
  }
  if (place) rowControls(ul, place.url)[place.index]?.focus({ preventScroll: true });

  const more = $<HTMLButtonElement>('show-more');
  more.hidden = left === 0;
  more.textContent = `Show more (${left} left)`;
}

/** A row's own controls, in order: its tick, its link, its status, its Remove. */
function rowControls(ul: HTMLElement, url: string): HTMLElement[] {
  const li = ul.querySelector(`li[data-url="${CSS.escape(url)}"]`);
  return li ? [...li.querySelectorAll<HTMLElement>('input, a, select, button')] : [];
}

/**
 * Which row control holds the focus: a redraw — a queue finishing a posting in
 * another tab — replaces every row, and must not drop the user's place.
 */
function focusedRowControl(ul: HTMLElement): { url: string; index: number } | undefined {
  const at = document.activeElement as HTMLElement | null;
  const url = at && ul.contains(at) ? at.closest('li')?.dataset.url : undefined;
  return url === undefined ? undefined : { url, index: rowControls(ul, url).indexOf(at!) };
}

/** A row's tick: what an action takes. A change redraws the bar alone. */
function rowTick(entry: JobUrlEntry): HTMLElement {
  const tick = document.createElement('input');
  tick.type = 'checkbox';
  tick.className = 'row-tick';
  tick.checked = ticked.has(entry.url);
  tick.setAttribute('aria-label', `Include ${shortUrl(entry.url)}`);
  tick.addEventListener('change', () => {
    if (tick.checked) ticked.add(entry.url);
    else ticked.delete(entry.url);
    renderPostingsBar();
  });
  // A whole tap's worth of target round a 20px box.
  const box = document.createElement('label');
  box.className = 'row-tickbox';
  box.append(tick);
  return box;
}

/** The tick box over the list: every row the filters show, and no other. */
function tickAllShown(): void {
  const shown = visibleEntries(postingsList);
  const all = tickState(shown, ticked) === 'all';
  for (const e of shown) {
    if (all) ticked.delete(e.url);
    else ticked.add(e.url);
  }
  void renderQueue();
}

function urlRow(entry: JobUrlEntry): HTMLElement {
  const li = document.createElement('li');
  li.dataset.url = entry.url;

  const meta = document.createElement('div');
  meta.className = 'meta';
  const a = document.createElement('a');
  a.href = entry.url;
  a.target = '_blank';
  a.rel = 'noreferrer';
  a.textContent = shortUrl(entry.url);
  a.title = entry.url;

  const sub = document.createElement('div');
  sub.className = 'sub';
  const info = document.createElement('small');
  info.textContent = postingInfo(entry, (ts) => relativeDay(ts));
  info.title = entry.history.map((h) => `${h.status} @ ${new Date(h.at).toLocaleString()}`).join('\n');

  sub.append(info);
  meta.append(a, sub);

  const actions = document.createElement('div');
  actions.className = 'row-actions';
  actions.append(inlineActions(entry), rowMenu(entry));

  li.append(rowTick(entry), meta, actions);
  return li;
}

async function setEntryStatus(url: string, status: JobUrlStatus): Promise<void> {
  await mutateJobUrls((all) => applyStatus(all, url, status));
  await renderQueue();
}

/** Desktop: status select + Remove, side by side. CSS hides this under 640px. */
function inlineActions(entry: JobUrlEntry): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'inline-actions row-actions';

  const status = document.createElement('select');
  status.setAttribute('aria-label', `Status for ${shortUrl(entry.url)}`);
  for (const s of ALL_JOB_STATUSES) {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = JOB_STATUS_LABELS[s];
    if (s === entry.status) opt.selected = true;
    status.appendChild(opt);
  }
  status.addEventListener('change', () => setEntryStatus(entry.url, status.value as JobUrlStatus));

  // Quiet, like every one-item Remove: it has an Undo, and a column of red boxes
  // down the list shouted over the postings.
  const remove = document.createElement('button');
  remove.className = 'btn-ghost btn-danger';
  remove.textContent = 'Remove';
  remove.addEventListener('click', () => removeWithUndo(entry));

  wrap.append(status, remove);
  return wrap;
}

/** Narrow: one 44px ⋮ button holding the same actions. CSS hides it above 640px. */
function rowMenu(entry: JobUrlEntry): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'rowmenu';

  const toggle = document.createElement('button');
  toggle.textContent = '⋮';
  toggle.setAttribute('aria-label', `Actions for ${shortUrl(entry.url)}`);
  toggle.setAttribute('aria-expanded', 'false');

  const menu = document.createElement('div');
  menu.className = 'rowmenu-list';
  menu.hidden = true;

  for (const s of ALL_JOB_STATUSES) {
    const b = document.createElement('button');
    b.textContent = s === entry.status ? `✓ ${JOB_STATUS_LABELS[s]}` : `Mark ${JOB_STATUS_LABELS[s].toLowerCase()}`;
    b.addEventListener('click', () => setEntryStatus(entry.url, s));
    menu.append(b);
  }
  const remove = document.createElement('button');
  remove.className = 'btn-ghost btn-danger';
  remove.textContent = 'Remove';
  remove.addEventListener('click', () => removeWithUndo(entry));
  menu.append(remove);

  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllMenus(menu);
    menu.hidden = !menu.hidden;
    toggle.setAttribute('aria-expanded', String(!menu.hidden));
  });

  wrap.append(toggle, menu);
  return wrap;
}

function closeAllMenus(except?: HTMLElement): void {
  document.querySelectorAll<HTMLElement>('.rowmenu-list').forEach((m) => {
    if (m !== except) m.hidden = true;
  });
  document.querySelectorAll('.rowmenu > button').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

/* ---------------- Undo ---------------- */

let undoTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Remove is a single tap on a row that is easy to mis-hit on a phone, and the
 * entry carries a status history that cannot be reconstructed — so it gets a
 * grace period rather than a confirmation dialog in the way of every delete.
 *
 * The removal is a tombstone, not a splice, so that a sync from the other device
 * cannot resurrect it. Undo is then simply the previous status logged again as a
 * later event, which is also how the other device will read it.
 */
async function removeWithUndo(entry: JobUrlEntry): Promise<void> {
  await mutateJobUrls((all) => deleteUrls(all, [entry.url]));
  await renderQueue();

  showToast(`Removed ${shortUrl(entry.url)}`, 'Undo', async () => {
    await mutateJobUrls((all) => restoreUrls(all, [{ url: entry.url, status: entry.status }]));
    await renderQueue();
  });
}

function showToast(label: string, action: string, onAction: () => void): void {
  const toast = $('toast');
  const button = $<HTMLButtonElement>('toast-action');
  $('toast-label').textContent = label;
  button.textContent = action;
  toast.hidden = false;

  const clone = button.cloneNode(true) as HTMLButtonElement;
  button.replaceWith(clone);
  clone.addEventListener('click', () => {
    toast.hidden = true;
    clearTimeout(undoTimer);
    onAction();
  });

  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { toast.hidden = true; }, 6000);
}

/* ---------------- The Postings filters ---------------- */

/** Store a filter change and draw it. */
function setFilter(patch: Partial<PostingsFilter>): void {
  postingsFilter = { ...postingsFilter, ...patch };
  // A change starts the list again at its first page.
  shownCount = PAGE_SIZE;
  void renderQueue();
}

/** Anything narrowing the list — what Clear filters clears. */
function filterIsSet(filter: PostingsFilter): boolean {
  return Object.entries(filter)
    .some(([k, v]) => v !== undefined && v !== EMPTY_FILTER[k as keyof PostingsFilter]);
}

/**
 * Every filter back to none, its boxes emptied. The ticks are left as they are: a row
 * spared on purpose must not come back into a Remove by itself.
 */
async function clearFilters(): Promise<void> {
  postingsFilter = { ...EMPTY_FILTER };
  shownCount = PAGE_SIZE;
  for (const key of ['match', 'keep', 'from', 'to']) $<HTMLInputElement>(`url-${key}`).value = '';
  await renderQueue();
  // The button that was pressed is gone with the filters.
  $('url-status').querySelector<HTMLElement>('button')?.focus();
}

/** Draw the filters from the latest list. */
function renderFilters(list: JobUrlEntry[]): void {
  renderStatusChips(list);
  renderSiteChips($('url-sites'), $<HTMLInputElement>('url-match'), list,
    (match) => setFilter({ match }));
  renderBatchSelect(list);
  renderAddedRange(list);
}

/**
 * Status chips counted against the other filters — "New 12" is how many of the
 * postings the words, age and batch pick out are waiting — so a chip that would
 * leave the list empty says so before it is pressed. Stale only while there is a
 * stale line to draw it with.
 */
function renderStatusChips(list: JobUrlEntry[]): void {
  const pool = filterPostings(list, { ...postingsFilter, view: 'any' }, staleLine);
  const counts: Record<JobView | 'any', number> = { any: pool.length, new: 0, done: 0, stale: 0 };
  for (const e of pool) {
    const view = jobView(e, staleLine);
    if (view) counts[view]++;
  }
  const views: Array<JobView | 'any'> = ['any', 'new', 'done'];
  if (staleLine > 0) views.push('stale');
  // A Stale filter with no stale line left (the setting turned off) falls back to
  // Any rather than showing an empty list with no chip pressed.
  if (!views.includes(postingsFilter.view)) postingsFilter = { ...postingsFilter, view: 'any' };
  const current = postingsFilter.view;
  $('url-status').replaceChildren(...views.map((key) => {
    const b = document.createElement('button');
    b.className = 'filter';
    b.type = 'button';
    b.dataset.view = key;
    b.setAttribute('aria-pressed', String(current === key));
    b.append(`${key === 'any' ? 'Any' : JOB_VIEW_LABELS[key]} `, countBadge(counts[key]));
    b.addEventListener('click', () => setFilter({ view: key }));
    return b;
  }));
}

/**
 * The sites with the most postings, one press each to put the site into (or take
 * it out of) the "Link has" box — the box stays the one source of truth, so what a
 * chip did is written there for the user to read and edit. `onPick` gets the box's
 * new value.
 */
function renderSiteChips(
  box: HTMLElement,
  input: HTMLInputElement,
  list: JobUrlEntry[],
  onPick: (value: string) => void,
): void {
  const terms = parseTerms(input.value);
  const sites = topSites(list);
  box.hidden = sites.length < 2;
  box.replaceChildren(...sites.map(({ host, count }) => {
    const on = terms.includes(foldText(host));
    const b = document.createElement('button');
    b.className = 'filter';
    b.type = 'button';
    b.dataset.site = host;
    b.setAttribute('aria-pressed', String(on));
    b.append(`${host} `, countBadge(count));
    b.addEventListener('click', () => {
      const parts = input.value.split(/[,\n]/).map((t) => t.trim()).filter(Boolean);
      const next = on ? parts.filter((t) => foldText(t) !== foldText(host)) : [...parts, host];
      input.value = next.join(', ');
      onPick(input.value);
    });
    return b;
  }));
}

/**
 * The batches — the queue's own, the ones Start and Add to name — newest first,
 * each with its state in words. Rebuilt only when the batches themselves change: a
 * storage write from a queue tab must not shut a list the user has open. A batch
 * picked that has gone falls back to every batch.
 */
function renderBatchSelect(list: JobUrlEntry[]): void {
  const batches = batchSummaries(list);
  const picked = postingsFilter.batch;
  if (picked !== undefined && !batches.some((b) => b.id === picked)) {
    postingsFilter = { ...postingsFilter, batch: undefined };
  }
  const select = $<HTMLSelectElement>('url-batch');
  const ids = batches.map((b) => b.id);
  // The ones with postings waiting, the running one first, then the finished.
  const ctx = batchContext();
  const item = (b: BatchSummary): [string, string] =>
    [String(b.id), batchOptionText(b, batchName(b.id, ids), batchState(b, ctx))];
  const open = batches.filter((b) => !batchIsOver(batchState(b, ctx)))
    .sort((a, b) => Number(b.id === ctx.running) - Number(a.id === ctx.running));
  const over = batches.filter((b) => batchIsOver(batchState(b, ctx)));
  const groups: SelectItem[] = [];
  if (open.length > 0) groups.push({ group: 'Waiting', options: open.map(item) });
  if (over.length > 0) groups.push({ group: FINISHED_BATCHES_TEXT, options: over.map(item) });
  fillSelectOnce(select, [['', 'Any batch'], ...groups]);
  const batch = postingsFilter.batch;
  select.value = batch === undefined ? '' : String(batch);
}

/**
 * The date boxes reach from the first day anything was added to the last — the
 * picker opens on days that hold postings, not on an empty month.
 */
function renderAddedRange(list: JobUrlEntry[]): void {
  const days = visibleUrls(list).map(lastAddedAt);
  const min = days.length ? dayValue(Math.min(...days)) : '';
  const max = days.length ? dayValue(Math.max(...days)) : '';
  const from = $<HTMLInputElement>('url-from');
  const to = $<HTMLInputElement>('url-to');
  for (const input of [from, to]) {
    input.min = min;
    input.max = max;
  }

  // One press each; pressed while the boxes hold exactly its range, and a press
  // on a pressed one empties them.
  const now = Date.now();
  $('url-ages').replaceChildren(...ADDED_PRESETS.map((key) => {
    const range = presetRange(key, now);
    const on = from.value === range.from && to.value === range.to;
    const b = document.createElement('button');
    b.className = 'filter';
    b.type = 'button';
    b.dataset.preset = key;
    b.setAttribute('aria-pressed', String(on));
    b.textContent = ADDED_PRESET_LABELS[key];
    b.addEventListener('click', () => {
      from.value = on ? '' : range.from;
      to.value = on ? '' : range.to;
      readAddedRange();
    });
    return b;
  }));

  const { addedFrom, addedBefore } = postingsFilter;
  const words = addedRangeText(addedFrom, addedBefore, now);
  const line = $('url-range-text');
  line.textContent = words;
  line.hidden = !words;
}

/** The two date boxes into the filter: "from" is its day's start, "to" takes all of its day. */
function readAddedRange(): void {
  setFilter({
    addedFrom: dayStart($<HTMLInputElement>('url-from').value),
    addedBefore: dayStart($<HTMLInputElement>('url-to').value, true),
  });
}

/**
 * Wire the filters: a `?` on each filter's name, its panel opening under
 * that filter's control — the last thing in its field, so the next filter moves
 * down rather than apart — then the boxes and the list.
 */
function initFilters(): void {
  for (const key of Object.keys(POSTINGS_HELP) as PostingsFilterKey[]) {
    const name = $(`url-${key}-label`);
    attachHelp(name, POSTINGS_HELP[key], (p) => name.closest('.field')!.append(p));
  }
  for (const key of ['match', 'keep'] as const) {
    const input = $<HTMLInputElement>(`url-${key}`);
    input.addEventListener('input', () => setFilter({ [key]: input.value }));
  }
  $('url-from').addEventListener('input', () => readAddedRange());
  $('url-to').addEventListener('input', () => readAddedRange());
  const batch = $<HTMLSelectElement>('url-batch');
  batch.addEventListener('change', () => setFilter({ batch: batch.value ? Number(batch.value) : undefined }));
}

/* ---------------- Session ---------------- */

function sendBg<T>(type: string, extra: Record<string, unknown> = {}): Promise<T | undefined> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, ...extra }, (resp) => {
      if (chrome.runtime.lastError) return resolve(undefined);
      resolve(resp as T);
    });
  });
}

let session: SessionState | undefined;
/** The batch picked in Start's list, while it is still offered; else Start's own. */
let pickedBatch: number | undefined;

/**
 * The queue's panel. Running: its batch, the tabs open and Stop queue. Idle: the
 * batches with postings waiting, the one Start offers (`nextRunBatch`, reported as
 * `session.batch`) picked unless the user picked another, and Start queue.
 */
async function renderSession(list: JobUrlEntry[]): Promise<void> {
  session = await sendBg<SessionState>(MSG.SESSION_STATE);
  const lead = $('session-lead');
  const sub = $('session-sub');
  const toggle = $<HTMLButtonElement>('session-toggle');
  const batch = $<HTMLInputElement>('batch-size');
  const pickRow = $('session-batch-row');
  const pick = $<HTMLSelectElement>('session-batch');
  const p = session?.progress;

  if (session?.active) {
    pickRow.hidden = true;
    const running = session.batchName ? `Running · ${session.batchName}` : 'Running';
    const open = p?.inFlight ?? 0;
    lead.textContent = `${running} — ${open} ${open === 1 ? 'tab' : 'tabs'} open`;
    sub.textContent = p && p.total > 0 ? `${p.done}/${p.total} done · ${p.queued} waiting` : '';
    toggle.textContent = ACTION_LABELS.stopQueue;
    toggle.setAttribute('aria-label', QUEUE_CONTROL_ARIA.stop);
    // Stop is not what the panel is for, so it is the plain button.
    toggle.className = '';
    toggle.disabled = false;
  } else {
    const waiting = batchSummaries(list).filter((b) => b.waiting > 0);
    if (pickedBatch !== undefined && !waiting.some((b) => b.id === pickedBatch)) pickedBatch = undefined;
    const chosen = pickedBatch ?? session?.batch;
    fillSelectOnce(pick, waiting.map((b): [string, string] => [String(b.id), batchPickText(b, nameOfBatch(b.id))]));
    if (chosen !== undefined && document.activeElement !== pick) pick.value = String(chosen);
    pickRow.hidden = waiting.length === 0;
    const b = waiting.find((w) => String(w.id) === pick.value);
    lead.textContent = b ? `${b.waiting} ${b.waiting === 1 ? 'posting' : 'postings'} waiting` : 'Queue is empty';
    // The batch's own tally: a batch stopped at 9/60 reads 9/60 here, and goes on from it.
    sub.textContent = b && b.done > 0 ? `${b.done}/${b.total} done` : '';
    toggle.textContent = ACTION_LABELS.startQueue;
    toggle.removeAttribute('aria-label');
    toggle.className = 'btn-primary';
    toggle.disabled = !b;
  }

  if (document.activeElement !== batch) {
    batch.value = String(session?.batchSize ?? (await getSettings()).sessionBatchSize);
  }
}

async function initSession(): Promise<void> {
  const batch = $<HTMLInputElement>('batch-size');
  const pick = $<HTMLSelectElement>('session-batch');

  // A phone cannot hold five job pages in memory, let alone on screen.
  if (matchMedia('(pointer: coarse)').matches) {
    const settings = await getSettings();
    if (settings.sessionBatchSize > 2) batch.placeholder = '2 suggested on mobile';
  }

  // Not `attachRowHelp`: these controls are not in a `.setrow`, they are fields in
  // the session card. The panels open under the two fields, inside the card —
  // not inside a `.field`, between a label and the control it names.
  const placeUnderFields = (panel: HTMLElement) => $('session-fields').after(panel);
  attachHelp($('batch-label'), SETTINGS_HELP.sessionBatchSize, placeUnderFields);
  attachHelp($('session-batch-label'), CONCEPT_HELP.batches, placeUnderFields);

  batch.addEventListener('change', async () => {
    const size = Math.min(20, Math.max(1, Number(batch.value) || 1));
    batch.value = String(size);
    const s = await getSettings();
    await saveSettings({ ...s, sessionBatchSize: size });
    // Resizing while running takes effect immediately: a bigger window tops up,
    // a smaller one simply stops refilling until it drains to the new size.
    if (session?.active) await sendBg(MSG.SESSION_START, { batchSize: size });
    await renderQueue();
  });

  pick.addEventListener('change', () => {
    pickedBatch = Number(pick.value);
    void renderQueue();
  });

  $('session-toggle').addEventListener('click', async () => {
    if (session?.active) {
      await sendBg(MSG.SESSION_STOP);
    } else {
      const chosen = Number(pick.value);
      await sendBg(MSG.SESSION_START, {
        batchSize: Number(batch.value) || undefined,
        batch: Number.isFinite(chosen) && pick.value !== '' ? chosen : undefined,
      });
      pickedBatch = undefined;
    }
    await renderQueue();
  });
}

/* ---------------- Queue actions ---------------- */

async function initUrls(): Promise<void> {
  // The section's own intro, from the catalog rather than written into the
  // markup — the hand-written version had drifted into calling our action
  // "submit", which is the site's control, not ours.
  attachHelp($('urls-heading'), CONCEPT_HELP.sessions);
  $('urls-section').querySelector('.hint')!.textContent = CONCEPT_HELP.sessions.short ?? '';

  $('add-urls').addEventListener('click', () => void addFromPaste());
  // Add to: a choice made here sticks — every add joins it — while the page is open.
  $('add-target').addEventListener('change', (e) => {
    const value = (e.target as HTMLSelectElement).value;
    lastAddedTarget = false;
    addPick = value === 'new' ? 'new' : Number(value);
  });
  // After the whole field, as Start's are: inside it the panel sat between the word
  // and the list.
  attachHelp($('add-target-label'), CONCEPT_HELP.batches,
    (panel) => $('add-target').closest('.field')!.after(panel));
  $('add-undo-inline').addEventListener('click', () => void undoAdd());
  // The clock stops while the user is on the line — hovering it, or tabbed to
  // its Undo — and starts again in full once they leave.
  addResultClock = holdableResult($('add-result'), () => {
    hideAddResult();
    lastAdded = [];
  });
  // Typing the next paste retires the last add's Undo: the line describes a press
  // that is no longer the latest thing on this box.
  $('urls-paste').addEventListener('input', () => {
    if ($('add-result').hidden) return;
    hideAddResult();
    lastAdded = [];
  });

  attachHelp($('postings-heading'), CONCEPT_HELP.postings);
  $('postings-section').querySelector('.hint')!.textContent = CONCEPT_HELP.postings.short ?? '';
  initFilters();
  $('url-reset').addEventListener('click', () => void clearFilters());

  $('show-more').addEventListener('click', () => {
    shownCount += MORE_POSTINGS;
    void renderQueue();
  });

  $('postings-tick').addEventListener('change', tickAllShown);
  const action = $<HTMLSelectElement>('postings-action');
  action.addEventListener('change', () => {
    postingsAction = action.value as PostingsAction;
    renderPostingsBar();
  });
  $('postings-go').addEventListener('click', () => void pressPostings());
  $('postings-really').addEventListener('click', () => void runPostings());
  $('postings-cancel').addEventListener('click', cancelPostings);
  $('postings-confirm').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelPostings();
  });
  $('postings-undo').addEventListener('click', () => void undoPostings());
  postingsClock = holdableResult($('postings-result'), hidePostingsResult);

  document.addEventListener('click', () => closeAllMenus());

  await renderQueue();
}

/* ---------------- Sync ---------------- */

function scopeItem(line: ScopeLine, sub?: string[]): HTMLLIElement {
  const li = document.createElement('li');
  const title = document.createElement('b');
  title.textContent = line.title;
  const detail = document.createElement('small');
  detail.textContent = line.detail;
  li.append(title, detail);
  if (sub?.length) {
    const ul = document.createElement('ul');
    ul.className = 'scope-sub';
    ul.replaceChildren(...sub.map((text) => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    li.append(ul);
  }
  return li;
}

/**
 * "What syncs": the user's one view of what leaves this browser in the
 * background. Rendered from the model sync runs on — `SYNC_DOMAINS`, the synced
 * settings and the local ones — so it cannot fall behind it.
 */
function renderSyncScope(): void {
  $('sync-scope-synced').replaceChildren(...SYNC_DOMAINS.map((d) => scopeItem(
    SYNC_SCOPE_TEXT[d],
    d === 'settings' ? SYNCED_SETTINGS.map((k) => SETTINGS_HELP[k].title) : undefined,
  )));
  $('sync-scope-local').replaceChildren(
    ...Object.values(LOCAL_SCOPE_TEXT).map((line) => scopeItem(line)),
    ...DEVICE_ONLY_TEXT.map((line) => scopeItem(line)),
  );
}

/** "40 posting(s), 9 profile field(s) and 12 lesson(s)" — what one side holds. */
function describeHoldings(s: SnapshotSummary): string {
  return `${s.postings} posting(s), ${s.fields} profile field(s) and ${s.lessons} lesson(s)`;
}

/** Where a status line to show after a reload is parked for the next page load. */
const AFTER_RELOAD_KEY = 'cf-sync-note';

/**
 * Show what a sync or an import brought in. A job list change is re-rendered in
 * place; anything else — the profile, the lessons, the settings — is drawn by a
 * dozen sections that read storage once at load, so the page reloads to show it,
 * carrying its status line across. Not while an edit is unsaved: the reload would
 * throw it away (and `beforeunload` would ask first), so it says to reload
 * instead.
 */
async function showArrived(beforeState: string, statusEl: HTMLElement, note: string): Promise<void> {
  await reflectArrival((await deviceFingerprint()) !== beforeState, statusEl, note);
}

/** `showArrived`'s second half, for when the background already said what changed. */
async function reflectArrival(changed: boolean, statusEl: HTMLElement, note: string): Promise<void> {
  const unsaved = [...document.querySelectorAll<HTMLElement>('.savebar')].some((b) => !b.hidden);
  if (!changed || unsaved) {
    setStatus(statusEl, !changed
      ? note
      : `${note}. Save your edits, then reload this page to see what arrived.`, 'ok');
    await renderQueue();
    return;
  }
  try {
    sessionStorage.setItem(AFTER_RELOAD_KEY, JSON.stringify({ id: statusEl.id, note }));
  } catch {
    /* No session storage: the reload still shows the new state, just without the note. */
  }
  location.reload();
}

/** The status line a reload in `showArrived` carried across, shown once. */
function showNoteFromBeforeReload(): void {
  try {
    const raw = sessionStorage.getItem(AFTER_RELOAD_KEY);
    if (!raw) return;
    sessionStorage.removeItem(AFTER_RELOAD_KEY);
    const { id, note } = JSON.parse(raw) as { id: string; note: string };
    const el = document.getElementById(id);
    if (el) setStatus(el, note, 'ok');
  } catch {
    /* Nothing to show. */
  }
}

/**
 * Options → Sync. Two ways to move the same state: through a Google account, or
 * as a file you carry yourself. Both end in the same `mergeSnapshots`, so
 * importing a backup and syncing cannot disagree about what combining means.
 */
async function initSync(): Promise<void> {
  const toggle = $<HTMLInputElement>('sync-enabled');
  const account = $('sync-account');
  const status = $('sync-status');
  const fileStatus = $('sync-file-status');
  const importInput = $<HTMLInputElement>('sync-import-input');

  const auto = $<HTMLInputElement>('sync-auto');
  attachHelp($('sync-heading'), SETTINGS_HELP.syncEnabled);
  attachRowHelp(toggle, SETTINGS_HELP.syncEnabled);
  attachRowHelp(auto, SETTINGS_HELP.syncAutomatically);
  attachHelp($('sync-client-heading'), CONCEPT_HELP.syncClient);
  renderSyncScope();
  showNoteFromBeforeReload();

  // With the switch off nothing below can run, so the account line, its buttons
  // and the OAuth client form are not shown. What syncs and the backup file stay:
  // one says what turning it on would do, the other works without it.
  const showControls = () => {
    for (const el of document.querySelectorAll<HTMLElement>('.sync-when-on')) el.hidden = !toggle.checked;
  };
  const initial = await getSettings();
  toggle.checked = initial.syncEnabled;
  auto.checked = initial.syncAutomatically;
  showControls();
  auto.addEventListener('change', async () => {
    await saveSettings({ ...(await getSettings()), syncAutomatically: auto.checked });
    setStatus(status, auto.checked ? 'Syncs by itself' : 'Syncs only when you press Sync now', 'ok');
  });
  toggle.addEventListener('change', async () => {
    showControls();
    await saveSettings({ ...(await getSettings()), syncEnabled: toggle.checked });
    setStatus(status, `Sync ${toggle.checked ? 'on' : 'off'}`, 'ok');
    await renderSync();
  });

  /**
   * Which account, and when it last ran. Written directly rather than through
   * `setStatus`, which clears anything non-error after three seconds: this is a
   * standing label, not a transient message, and it is the one thing most likely
   * to be wrong (the second machine authorized as a different account).
   */
  function showAccount(text: string, bad = false): void {
    account.textContent = text;
    account.className = `status ${bad ? 'err' : ''}`.trim();
  }

  async function renderSync(state?: SyncState): Promise<void> {
    const s = state ?? (await sendBg<SyncState>(MSG.SYNC_STATE));
    // The refresh token decides this, not the account label. An account line can
    // be blank — the email comes from the id_token and a consent screen without
    // the `email` claim returns none — and inferring "not connected" from that
    // disabled Disconnect on the one state that most needs clearing.
    const connected = s?.connected === true;
    $<HTMLButtonElement>('sync-connect').textContent = connected ? 'Switch account' : 'Connect';
    // Disabled rather than hidden: `.btn` sets a `display`, which beats the UA
    // stylesheet's `[hidden]`, so a hidden button here is simply a visible one.
    // It also keeps the row from reflowing under the pointer on connect.
    $<HTMLButtonElement>('sync-now').disabled = !connected || !toggle.checked;
    $<HTMLButtonElement>('sync-disconnect').disabled = !connected;

    // Connect is what a missing client actually blocks, so it is disabled with
    // the account line pointing at the form below rather than failing there.
    $<HTMLButtonElement>('sync-connect').disabled = s?.configured === false;

    if (s?.configured === false) {
      showAccount('Sync needs a Google OAuth client — see “Google OAuth client” below, and its setup guide', true);
    } else if (connected) {
      const when = s.lastSyncAt ? `last synced ${formatDayTime(s.lastSyncAt)}` : 'not synced yet';
      // Google did not say which account, so the honest thing is to say so
      // rather than print "undefined" where the email goes.
      showAccount(`Syncing through ${s.account ?? 'a Google account'} — ${when}`);
    } else {
      showAccount('Not connected to a Google account');
    }
    // Why the last sync failed stands in a block of its own until one succeeds;
    // the status line is for what a press here just did.
    const mismatch = s?.emailMismatch;
    $('sync-problem').hidden = !mismatch && !s?.lastError;
    // Red is for what waits on the user, as on the badge.
    $('sync-problem').classList.toggle('waiting', !mismatch && !!s?.retryAt);
    $('sync-combine').hidden = !mismatch;
    $('sync-problem-text').textContent = mismatch
      ? `Nothing was combined: this Google account holds the details of ${mismatch.remote}, `
        + `and this browser’s are ${mismatch.local}. If both are you, combine anyway — `
        + 'where the two differ, the newer change is kept. If not, switch account.'
      : s?.lastError
        ? `Last sync failed: ${s.retryAt
          ? `${s.lastError.replace(/\.$/, '')} — it tries again by itself at ${formatTime(Math.max(s.retryAt, Date.now()))}.`
          : s.lastError}`
        : '';
  }

  /* --- The OAuth client, entered here rather than built in --- */

  const clientId = $<HTMLInputElement>('sync-client-id');
  const clientSecret = $<HTMLInputElement>('sync-client-secret');
  const clientStatus = $('sync-client-status');
  const redirect = $<HTMLInputElement>('sync-redirect-uri');

  // Derived from this browser's extension ID, so it differs between machines and
  // cannot be printed in the help text — each browser's has to go on the client.
  redirect.value = chrome.identity.getRedirectURL();

  // The id is prefilled from what is stored; the secret deliberately is not. It
  // is write-only here, so a screen-share does not carry it, and leaving the
  // field blank on save keeps whatever is already stored.
  const stored = await readSyncClient();
  clientId.value = stored.clientId;
  clientSecret.placeholder = stored.clientSecret ? 'Stored — type to replace' : 'GOCSPX-…';

  $('sync-client-save').addEventListener('click', async () => {
    // Emptying the id is how a credential is taken back off this machine, so the
    // secret goes with it rather than being left behind on its own.
    const wanted = clientId.value.trim();
    const secret = wanted
      ? clientSecret.value.trim() || (await readSyncClient()).clientSecret
      : '';
    const s = await sendBg<SyncState>(MSG.SYNC_SET_CLIENT, {
      clientId: wanted,
      clientSecret: secret,
    });
    if (!s || 'error' in s) {
      return setStatus(clientStatus, String((s as { error?: string })?.error), 'err');
    }
    clientSecret.value = '';
    clientId.value = s.clientId ?? '';
    clientSecret.placeholder = s.clientId ? 'Stored — type to replace' : 'GOCSPX-…';
    setStatus(
      clientStatus,
      s.clientId ? 'Saved. Press Connect to authorize a Google account.' : 'Client removed.',
      'ok',
    );
    await renderSync(s);
  });

  $('sync-redirect-copy').addEventListener('click', () => copyField(redirect, clientStatus));

  // The guide is the Help tab's last section, not a second copy here.
  $('sync-guide-open').addEventListener('click', () => {
    selectTab('help');
    revealSection('sync-guide-section');
  });

  $('sync-connect').addEventListener('click', async () => {
    setStatus(status, 'Waiting for Google…');
    const s = await sendBg<SyncState>(MSG.SYNC_CONNECT);
    if (!s || 'error' in s) return setStatus(status, String((s as { error?: string })?.error), 'err');
    // The toggle, not the account, is what makes Sync now pressable. It is on by
    // default, but a user may have switched it off — and then naming the disabled
    // button would be the last step of a walkthrough that does nothing.
    setStatus(status, toggle.checked
      ? 'Connected. Press Sync now to combine the two browsers.'
      : 'Connected. Switch “Sync this browser” on above to start syncing.', 'ok');
    await renderSync(s);
  });

  $('sync-disconnect').addEventListener('click', async () => {
    // The database stays; only the tokens go. Saying so matters — "disconnect"
    // reads like "delete" next to a list of sixty postings.
    await renderSync(await sendBg<SyncState>(MSG.SYNC_DISCONNECT));
    setStatus(status, 'Disconnected. Everything on this browser is untouched.', 'ok');
  });

  $('sync-now').addEventListener('click', () => void runSync(false));
  $('sync-combine-anyway').addEventListener('click', () => void runSync(true));

  async function runSync(combineAnyway: boolean): Promise<void> {
    setStatus(status, 'Syncing…');
    const before = await deviceFingerprint();
    syncingHere = true;
    const s = await sendBg<SyncState>(MSG.SYNC_NOW, { combineAnyway });
    // The run's own `arrivedAt` lands in storage around now; this press answers
    // for it below, so the page does not reload twice.
    setTimeout(() => { syncingHere = false; }, 1500);
    if (!s) return setStatus(status, 'No answer from the extension', 'err');
    // Same check as Connect and Save client beside it. Without it a throw from
    // outside `syncNow`'s own catch arrives as `{error}`, which carries no
    // `lastError` — so the run below reported "Synced", in green, for a sync
    // that did not happen, next to an account line that read "Not connected".
    if ('error' in s) {
      return setStatus(status, String((s as { error?: string }).error), 'err');
    }
    if (s.lastError) {
      // Drawn from what is stored: a refused press is not, so it is said here.
      await renderSync();
      // The other browser's changes can be in even though ours did not get out.
      if ((await deviceFingerprint()) !== before) {
        return reflectArrival(true, status, 'Changes from your other browser arrived, but this one’s were not sent');
      }
      return $('sync-problem').hidden ? setStatus(status, s.lastError, 'err') : setStatus(status, '');
    }
    await renderSync(s);
    await showArrived(before, status, 'Synced');
  }

  /* --- The same state as a file --- */

  $('sync-export').addEventListener('click', async () => {
    // An anchor download from this page: it needs no `downloads` permission, and a
    // service worker has no `URL.createObjectURL` to do it with.
    const snapshot = await buildSnapshot();
    const blob = new Blob([JSON.stringify(snapshot)], { type: 'application/json' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = snapshotFilename(new Date());
    a.click();
    URL.revokeObjectURL(href);
    setStatus(fileStatus, `Exported ${describeHoldings(summarizeSnapshot(snapshot))}`, 'ok');
  });

  $('sync-import').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    importInput.value = '';
    try {
      const local = await buildSnapshot();
      const before = await deviceFingerprint();
      const merged = await mergeIntoLocal(parseSnapshot(await file.text()));
      const added = summarizeSnapshot(merged).postings - summarizeSnapshot(local).postings;
      await showArrived(before, fileStatus, added > 0 ? `Combined — ${added} posting(s) added` : 'Combined');
    } catch (e) {
      setStatus(fileStatus, (e as Error).message, 'err');
    }
  });

  // A sync this page did not start — after a change, or the one on opening —
  // can bring in new values too. The sections that read storage once at load
  // would then show the old ones, and saving one would re-stamp it over what
  // arrived; so the page redraws the same way a Sync now does.
  let seenArrival: number | undefined = (await chrome.storage.local.get('syncStatus'))
    .syncStatus?.arrivedAt as number | undefined;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.syncStatus) return;
    const arrived = (changes.syncStatus.newValue as { arrivedAt?: number } | undefined)?.arrivedAt;
    void renderSync();
    if (!arrived || arrived === seenArrival) return;
    seenArrival = arrived;
    if (syncingHere) return;
    void reflectArrival(true, status, 'Synced — changes from your other browser arrived');
  });

  await renderSync();
}

/** A Sync now from this page is running; it reports its own arrivals. */
let syncingHere = false;

/* ---------------- Sync badge ---------------- */

/**
 * The top bar's sync chip: whether this browser is in step with the other, on
 * every tab. Drawn from the background's sync state (`syncBadge` decides the
 * state and the words), redrawn whenever the sync's status, its tokens or the
 * settings change, and every half minute so "2 min ago" keeps counting.
 */
async function initSyncBadge(): Promise<void> {
  const badge = $<HTMLAnchorElement>('sync-badge');
  const dot = badge.querySelector<HTMLElement>('.cf-dot')!;
  const text = badge.querySelector<HTMLElement>('.sync-badge-text')!;
  let pending: Promise<void> | undefined;

  const render = async () => {
    const [state, settings] = await Promise.all([sendBg<SyncState>(MSG.SYNC_STATE), getSettings()]);
    const shown = state && !('error' in state)
      ? syncBadge({ ...state, enabled: settings.syncEnabled })
      : null;
    badge.hidden = !shown;
    if (!shown) return;
    // Only a failure tints the chip: in step is the normal state, and the accent's
    // tint is too close to the failure's red.
    badge.className = `chip cf-sync sync-badge${shown.tone === 'err' ? ' err' : ''}`;
    dot.className = `cf-dot ${shown.tone}`;
    text.textContent = shown.text;
    const why = (shown.state === 'failed' || shown.state === 'retrying') && state?.lastError ? `: ${state.lastError}` : '';
    badge.setAttribute('aria-label', `${shown.text}${why} — open the Sync tab`);
  };
  const refresh = () => { pending ??= render().finally(() => { pending = undefined; }); };

  badge.addEventListener('click', (e) => {
    e.preventDefault();
    selectTab('sync');
    // The Sync view, even when Backup was the one left open.
    revealSection('sync-section');
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.syncStatus || changes.syncAuth || changes.settings || changes.syncClient)) {
      refresh();
    }
  });
  setInterval(refresh, 30_000);
  await render();
}

/* ---------------- Getting started ---------------- */

/**
 * The first-run checklist. Every step's tick is derived from storage rather
 * than remembered, so it cannot claim something is done that is not — and the
 * whole card disappears once the list is finished or dismissed.
 *
 * It lives on the Queue tab because that is where the page opens, and a new
 * user's problem is not "which tab" but "what am I supposed to do first".
 */
/** Where the checklist's dismissal is kept. Not a setting: it changes nothing the extension does. */
const START_DISMISSED_KEY = 'gettingStartedDismissed';

async function renderGettingStarted(): Promise<void> {
  const section = $('start-section');
  const dismissed = (await chrome.storage.local.get(START_DISMISSED_KEY))[START_DISMISSED_KEY];
  if (dismissed) { section.hidden = true; return; }

  const [profile, cv, urls] = await Promise.all([getProfile(), getCv(), getJobUrls()]);

  // `at` is the section the step is actually about and `focus` the control it
  // wants pressed or typed into: the tab alone is not an answer, and for the two
  // queue steps it is not even a change — the checklist is already on that tab.
  // `focus` is a selector rather than an id because the profile inputs are built
  // from the field list and only carry `data-field`.
  const steps: Array<{
    label: string; done: boolean; tab?: TabName; at?: string; focus?: string;
  }> = [
    {
      label: 'Add your details',
      done: Object.values(profile.values).some((v) => v?.trim()),
      tab: 'profile',
      at: 'profile-section',
      focus: '#profile-form [data-field]',
    },
    { label: 'Upload your CV', done: !!cv, tab: 'profile', at: 'cv-section', focus: '#cv-input' },
    {
      label: 'Paste some job links',
      done: urls.length > 0,
      tab: 'queue',
      at: 'import-section',
      focus: '#urls-paste',
    },
    {
      label: 'Add an answer for a question you get asked a lot',
      done: (profile.customFields ?? []).length > 0,
      tab: 'profile',
      at: 'custom-section',
      focus: '#answer-question',
    },
    {
      // Named for what the tick actually means. Nothing here requires a
      // session: a posting is marked done from its row, and a sync can arrive
      // carrying finished ones — so a step reading "Start a session" ticked
      // itself with the session panel never touched. There is no persistent "a session was
      // started" record to test instead, so the label is what moves. The Go
      // button still points at the session panel: starting one is the way to do
      // this that the extension is built around.
      label: 'Open some postings from the queue',
      done: urls.some((u) => u.status !== 'new'),
      tab: 'queue',
      at: 'session-panel',
      focus: '#session-toggle',
    },
  ];

  // Nothing left to guide: stop taking up the top of the page.
  section.hidden = steps.every((s) => s.done);
  if (section.hidden) return;

  $('start-steps').replaceChildren(...steps.map((step) => {
    const li = document.createElement('li');
    li.className = `startstep${step.done ? ' done' : ''}`;

    const mark = document.createElement('span');
    mark.className = `startstep-mark${step.done ? ' cf-dot ok' : ''}`;
    mark.setAttribute('role', 'img');
    // The tick is a state, not decoration, and the class carrying it is invisible
    // to a screen reader.
    mark.setAttribute('aria-label', step.done ? 'done' : 'to do');

    const label = document.createElement('span');
    label.className = 'startstep-label';
    label.textContent = step.label;

    li.append(mark, label);
    if (step.tab && !step.done) {
      const go = document.createElement('button');
      go.className = 'btn-ghost startstep-go';
      go.textContent = 'Go →';
      go.addEventListener('click', () => {
        selectTab(step.tab!);
        // selectTab unhides the panel synchronously, so the section can be
        // measured immediately.
        if (step.at) revealSection(step.at, step.focus);
      });
      li.append(go);
    }
    return li;
  }));
}

function initGettingStarted(): void {
  $('start-dismiss').addEventListener('click', async () => {
    $('start-section').hidden = true;
    await chrome.storage.local.set({ [START_DISMISSED_KEY]: true });
  });
}

/* ---------------- Boot ---------------- */

function customFieldsChanged(change: chrome.storage.StorageChange): boolean {
  const ids = (v: unknown) => JSON.stringify((v as Profile | undefined)?.customFields ?? []);
  const words = (v: unknown) => JSON.stringify((v as Profile | undefined)?.keywords ?? {});
  return ids(change.oldValue) !== ids(change.newValue) || words(change.oldValue) !== words(change.newValue);
}

/** Focus is in one of the lists of answers — a redraw now would lose what is being typed. */
function editingAnswers(): boolean {
  const active = document.activeElement;
  return !!active && ['custom-fields', 'also-list'].some((id) => $(id).contains(active));
}

async function main(): Promise<void> {
  initTabs();
  initScrollFade();
  initHelp();
  initGettingStarted();
  await Promise.all([
    initProfile(), initAlsoAsked(), initCustomFields(), initWontFill(), initCv(), initCoverLetter(),
    initSettings(), initSession(), initUrls(), initSync(), initSyncBadge(),
  ]);
  await renderGettingStarted();

  const { tab, at, focus } = parseHash();
  selectTab(tab ?? 'queue', false);

  // `&at=<section>` finishes the journey. A tab is not a destination: the URL
  // importer is the third section of the Queue tab and the config JSON is below
  // a reference and a chip row, so a link that only switched tab left the user
  // to find the thing it was sent for. Same helper the checklist's "Go →" uses,
  // and it has to run after the panels are built and shown.
  if (at) revealSection(at, focus);

  // The session runs in the background; reflect its progress without a reload.
  // The checklist ticks off the same events, so it refreshes here too — and an
  // answer remembered on a page lands in Your answers while this tab is open. Not
  // while the user is editing one of those lists: a redraw would take the box from
  // under their hands. It catches up on the next change.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' || area === 'session') {
      void renderQueue();
      void renderGettingStarted();
    }
    if (area !== 'local') return;
    const answersChanged = 'lessons' in changes || ('profile' in changes && customFieldsChanged(changes.profile));
    if (answersChanged) void (editingAnswers() ? renderBulkBars() : renderAnswers());
  });

  // Boot is done — every read this page makes at startup has landed, and so has
  // the capture prune, which is a read-modify-write of storage. `load` says
  // nothing about that: it fires while `main` is still awaiting. Anything that
  // writes storage underneath a booting options page has to wait for this or it
  // races the prune, and the E2E archive spec is exactly that shape.
  document.body.dataset.ready = '1';

  // Opening Options is when someone looks at their data, so pull the other
  // browser's changes now — if "Sync automatically" is on and the last sync is
  // over a minute old (the background decides). What arrives comes back through
  // `syncStatus`, which the Sync tab and the badge already watch.
  void sendBg(MSG.SYNC_AUTO);
}

main().catch((e) => console.error('[chromium-filler] options failed', e));
