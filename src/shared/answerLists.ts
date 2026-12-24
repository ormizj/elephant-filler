/**
 * The three Options lists that grow by themselves — Your answers (`custom`), Also
 * asked as (`also`) and Won't fill (`wontfill`): what a search finds in each, and
 * taking what it found out in one press, with the way back.
 *
 * What is taken is what is found, so both read the same `…Hits`. Pure: the caller
 * writes through `mutateProfile`/`mutateLessons`, which date the change for sync.
 */

import type { CustomField, FieldKey, Lesson, Profile } from './types';
import { lessonsFor, sameSignature, targetField } from './lessons';
import { matchesQuery } from './listSearch';
import { fieldChoices, fieldLabel, fieldValue } from './profileFields';
import { fingerprint } from './questionText';

export type AnswerList = 'custom' | 'also' | 'wontfill';

/** What ties a learned question to more than its wording, said beside it — never as a tooltip. */
export function lessonNote(lesson: Lesson): string | undefined {
  const sig = lesson.signature;
  if (sig.host) return `on ${sig.host} only`;
  if (sig.index !== undefined) return 'by position';
  if (sig.section) return `in “${sig.section}”`;
  return undefined;
}

/** The answers a search finds: by name, value, wording, or a question they fill. */
export function answerHits(profile: Profile, lessons: readonly Lesson[], query: string): CustomField[] {
  return (profile.customFields ?? []).filter((f) => matchesQuery([
    f.label, f.value, ...f.keywords, ...lessonsFor(lessons, f.id).map((l) => l.label),
  ], query));
}

/**
 * The answer already kept for this question. Adding a second would help neither: two
 * equal wordings tie, and a tie fills nothing. A question in a script `fingerprint`
 * does not read is compared as written.
 */
export function answerFor(profile: Profile, question: string): CustomField | undefined {
  const key = (text: string) => fingerprint(text) || text.trim().toLowerCase();
  const asked = key(question);
  return asked ? (profile.customFields ?? []).find((f) => key(f.label) === asked) : undefined;
}

/**
 * How many questions an answer fills: its wordings, the questions remembered for it,
 * and its own name — which is a wording only when the user wrote it.
 */
export function questionCount(field: CustomField, lessons: readonly Lesson[]): number {
  return (field.learned ? 0 : 1) + field.keywords.length + lessonsFor(lessons, field.id).length;
}

/** One built-in detail with the questions of it that a search finds. */
export interface AlsoHit {
  field: FieldKey;
  words: string[];
  lessons: Lesson[];
  /** How many questions it fills in all, found or not. */
  total: number;
}

/**
 * The other questions the details fill. Judged a question at a time, with its
 * detail's name and value: "preferred" finds the one question, "email" or the
 * address itself finds every question Email fills.
 */
export function alsoHits(profile: Profile, lessons: readonly Lesson[], query: string): AlsoHit[] {
  return fieldChoices(profile).filter((c) => c.group === 'builtIn').map(({ id }) => {
    const field = id as FieldKey;
    const about = [fieldLabel(profile, field), fieldValue(profile, field)];
    const words = profile.keywords?.[field] ?? [];
    const learned = lessonsFor(lessons, field);
    return {
      field,
      words: words.filter((w) => matchesQuery([...about, w], query)),
      lessons: learned.filter((l) => matchesQuery([...about, l.label, lessonNote(l)], query)),
      total: words.length + learned.length,
    };
  }).filter((h) => h.words.length + h.lessons.length > 0);
}

/** The questions set aside that a search finds: by their words, site, or note. */
export function wontFillHits(lessons: readonly Lesson[], query: string): Lesson[] {
  return lessons.filter((l) => !targetField(l) && matchesQuery([l.label, l.taughtOn, lessonNote(l)], query));
}

/** What one press took out, each with its place in its list, so Undo puts it back there. */
export interface Taken {
  fields: Array<{ at: number; field: CustomField }>;
  lessons: Array<{ at: number; lesson: Lesson }>;
  words: Array<{ at: number; field: FieldKey; word: string }>;
}

/** Everything the list shows under `query` — all of it when there is none. */
export function takeFrom(key: AnswerList, query: string, profile: Profile, lessons: readonly Lesson[]): Taken {
  const taken: Taken = { fields: [], lessons: [], words: [] };
  const gone = new Set<Lesson>();
  if (key === 'custom') {
    const hits = new Set(answerHits(profile, lessons, query));
    (profile.customFields ?? []).forEach((field, at) => { if (hits.has(field)) taken.fields.push({ at, field }); });
    for (const f of hits) for (const l of lessonsFor(lessons, f.id)) gone.add(l);
  } else if (key === 'also') {
    for (const hit of alsoHits(profile, lessons, query)) {
      const words = new Set(hit.words);
      profile.keywords![hit.field]?.forEach((word, at) => {
        if (words.has(word)) taken.words.push({ at, field: hit.field, word });
      });
      for (const l of hit.lessons) gone.add(l);
    }
  } else {
    for (const l of wontFillHits(lessons, query)) gone.add(l);
  }
  lessons.forEach((lesson, at) => { if (gone.has(lesson)) taken.lessons.push({ at, lesson }); });
  return taken;
}

/** How many entries of the list that was: answers for Your answers, questions for the others. */
export function takenCount(key: AnswerList, taken: Taken): number {
  return key === 'custom' ? taken.fields.length : taken.words.length + taken.lessons.length;
}

export function profileWithout(profile: Profile, taken: Taken): Profile {
  const next = { ...profile };
  if (taken.fields.length) {
    const ids = new Set(taken.fields.map((t) => t.field.id));
    next.customFields = (profile.customFields ?? []).filter((f) => !ids.has(f.id));
  }
  if (taken.words.length) {
    next.keywords = { ...profile.keywords };
    for (const { field, word } of taken.words) {
      next.keywords[field] = (next.keywords[field] ?? []).filter((w) => w !== word);
    }
  }
  return next;
}

/** Also drops a question linked to a removed answer since: it would point at nothing. */
export function lessonsWithout(lessons: readonly Lesson[], taken: Taken): Lesson[] {
  const ids = new Set(taken.lessons.map((t) => t.lesson.id));
  const fields = new Set<string>(taken.fields.map((t) => t.field.id));
  return lessons.filter((l) => !ids.has(l.id) && !fields.has(targetField(l) ?? ''));
}

/** Undo: what was taken, back in its place. What is there again already is left as it is. */
export function restoreProfile(profile: Profile, taken: Taken): Profile {
  const next = { ...profile };
  if (taken.fields.length) {
    const list = [...(profile.customFields ?? [])];
    for (const { at, field } of taken.fields) {
      if (!list.some((f) => f.id === field.id)) list.splice(at, 0, field);
    }
    next.customFields = list;
  }
  if (taken.words.length) {
    next.keywords = { ...profile.keywords };
    for (const { at, field, word } of taken.words) {
      const list = [...(next.keywords[field] ?? [])];
      if (!has(list, word)) list.splice(at, 0, word);
      next.keywords[field] = list;
    }
  }
  return next;
}

/** Undo for the questions. One learned again meanwhile is the user's latest word: it stays. */
export function restoreLessons(lessons: readonly Lesson[], taken: Taken): Lesson[] {
  const list = [...lessons];
  for (const { at, lesson } of taken.lessons) {
    if (!list.some((l) => l.id === lesson.id || sameSignature(l.signature, lesson.signature))) list.splice(at, 0, lesson);
  }
  return list;
}

/**
 * An edit made on a card showing only the wordings a search found (`shown` → `next`),
 * applied to all of them: the hidden ones are not the edit's to drop.
 */
export function applyChipEdit(stored: readonly string[], shown: readonly string[], next: readonly string[]): string[] {
  const dropped = new Set(shown.filter((w) => !next.includes(w)));
  const kept = stored.filter((w) => !dropped.has(w));
  return [...kept, ...next.filter((w) => !shown.includes(w) && !has(kept, w))];
}

function has(list: readonly string[], word: string): boolean {
  return list.some((w) => w.toLowerCase() === word.toLowerCase());
}
