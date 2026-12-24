import { describe, expect, it } from 'vitest';
import {
  alsoHits, answerFor, answerHits, applyChipEdit, lessonsWithout, profileWithout, questionCount, restoreLessons, restoreProfile, takeFrom,
  takenCount, wontFillHits,
} from './answerLists';
import type { CustomField, Lesson, Profile } from './types';

const answer = (id: string, label: string, value: string, keywords: string[] = []): CustomField =>
  ({ id, label, kind: 'text', value, keywords });
const lesson = (id: string, label: string, field: string | undefined, extra: Partial<Lesson> = {}): Lesson => ({
  id, label, signature: { question: label.toLowerCase(), kind: 'text' },
  target: field ? { field: field as never } : { ignore: true }, createdAt: 1, hits: 2, ...extra,
});

const profile: Profile = {
  values: { email: 'ada@example.com', city: 'London', firstName: 'Ada' },
  keywords: { email: ['e-mail address', 'reach you'], firstName: ['christian name'] },
  customFields: [
    answer('c_a', 'Notice period', '1 month'),
    answer('c_b', 'Salary', '90k', ['compensation']),
    answer('c_c', 'Start date', 'In a month'),
  ],
};
const lessons: Lesson[] = [
  lesson('l1', 'Preferred contact', 'email'),
  lesson('l2', 'When could you start?', 'c_a'),
  lesson('l3', 'Where are you based?', 'city'),
  lesson('l4', 'Expected pay', undefined, { taughtOn: 'jobs.acme.test' }),
  lesson('l5', 'Fax', undefined, { signature: { question: 'fax', kind: 'text', section: 'reference 1' } }),
];

const remove = (key: 'custom' | 'also' | 'wontfill', query: string) => {
  const taken = takeFrom(key, query, profile, lessons);
  return { taken, profile: profileWithout(profile, taken), lessons: lessonsWithout(lessons, taken) };
};

describe('answerLists — adding an answer', () => {
  it('finds the answer a question already has, however it is punctuated', () => {
    expect(answerFor(profile, ' notice  period * ')?.id).toBe('c_a');
    expect(answerFor(profile, 'Notice')).toBeUndefined();
    expect(answerFor(profile, '  ')).toBeUndefined();
  });

  it('compares a question in another script as written', () => {
    const p: Profile = { ...profile, customFields: [answer('c_h', 'ותק', '7'), answer('c_i', 'שכר', '9')] };
    expect(answerFor(p, 'שכר ')?.id).toBe('c_i');
    expect(answerFor(p, 'זמינות')).toBeUndefined();
  });

  it('counts its wordings and questions, and its name only when the user wrote it', () => {
    expect(questionCount(profile.customFields![0], lessons)).toBe(2);
    expect(questionCount(profile.customFields![1], lessons)).toBe(2);
    expect(questionCount({ ...profile.customFields![0], learned: true }, lessons)).toBe(1);
  });
});

describe('answerLists — what a search finds', () => {
  it('finds an answer by its name, its value, a wording or a question it fills', () => {
    const ids = (q: string) => answerHits(profile, lessons, q).map((f) => f.id);
    expect(ids('')).toHaveLength(3);
    expect(ids('salary')).toEqual(['c_b']);
    expect(ids('month')).toEqual(['c_a', 'c_c']);
    expect(ids('compensation')).toEqual(['c_b']);
    expect(ids('could you start')).toEqual(['c_a']);
  });

  it('narrows a detail to the questions that match, and takes them all by its name or value', () => {
    const one = (q: string) => alsoHits(profile, lessons, q)
      .map((h) => [h.field, h.words.length + h.lessons.length, h.total]);
    expect(one('')).toEqual([['email', 3, 3], ['firstName', 1, 1], ['city', 1, 1]]);
    expect(one('preferred')).toEqual([['email', 1, 3]]);
    expect(one('ada@example')).toEqual([['email', 3, 3]]);
    expect(one('london')).toEqual([['city', 1, 1]]);
    expect(one('email preferred')).toEqual([['email', 1, 3]]);
    // Two questions of one detail do not add up to a match.
    expect(one('preferred reach')).toEqual([]);
  });

  it('finds a question set aside by its words, its site and the note beside it', () => {
    const ids = (q: string) => wontFillHits(lessons, q).map((l) => l.id);
    expect(ids('')).toHaveLength(2);
    expect(ids('pay')).toEqual(['l4']);
    expect(ids('acme')).toEqual(['l4']);
    expect(ids('reference')).toEqual(['l5']);
  });
});

describe('answerLists — removing and putting back', () => {
  it('takes the answers found, with the questions they fill', () => {
    const r = remove('custom', 'notice');
    expect(takenCount('custom', r.taken)).toBe(1);
    expect(r.profile.customFields!.map((f) => f.id)).toEqual(['c_b', 'c_c']);
    expect(r.lessons.map((l) => l.id)).toEqual(['l1', 'l3', 'l4', 'l5']);
    expect(r.profile.values).toEqual(profile.values);
  });

  it('takes only the matching questions of a detail, never its value', () => {
    const r = remove('also', 'preferred');
    expect(takenCount('also', r.taken)).toBe(1);
    expect(r.profile).toEqual(profile);
    expect(r.lessons.map((l) => l.id)).toEqual(['l2', 'l3', 'l4', 'l5']);
    const word = remove('also', 'reach');
    expect(word.profile.keywords!.email).toEqual(['e-mail address']);
    expect(word.profile.values).toEqual(profile.values);
  });

  it('takes everything with no search', () => {
    expect(remove('custom', '').profile.customFields).toEqual([]);
    expect(takenCount('also', remove('also', '').taken)).toBe(5);
    expect(remove('wontfill', '').lessons.map((l) => l.id)).toEqual(['l1', 'l2', 'l3']);
  });

  it('puts exactly what it took back, in place', () => {
    for (const key of ['custom', 'also', 'wontfill'] as const) {
      for (const query of ['', 'month', 'preferred', 'reach', 'pay']) {
        const r = remove(key, query);
        expect(restoreProfile(r.profile, r.taken), `${key} ${query}`).toEqual(profile);
        expect(restoreLessons(r.lessons, r.taken), `${key} ${query}`).toEqual(lessons);
      }
    }
  });

  it('leaves what was learned meanwhile alone', () => {
    const r = remove('wontfill', 'fax');
    const fresh = { ...lesson('new', 'Fax', 'phone'), signature: lessons[4].signature };
    const back = restoreLessons([...r.lessons, fresh], r.taken);
    expect(back.filter((l) => l.label === 'Fax')).toEqual([fresh]);

    const w = remove('also', 'reach');
    const added: Profile = { ...w.profile, keywords: { ...w.profile.keywords, email: ['e-mail address', 'Reach you'] } };
    expect(restoreProfile(added, w.taken).keywords!.email).toEqual(['e-mail address', 'Reach you']);
  });
});

describe('applyChipEdit', () => {
  it('keeps the wordings a search hides', () => {
    expect(applyChipEdit(['a', 'b', 'c'], ['b'], [])).toEqual(['a', 'c']);
    expect(applyChipEdit(['a', 'b', 'c'], ['b'], ['b', 'd'])).toEqual(['a', 'b', 'c', 'd']);
    expect(applyChipEdit(['a', 'b'], ['b'], ['b', 'A'])).toEqual(['a', 'b']);
    expect(applyChipEdit(['a', 'b'], ['a', 'b'], ['a'])).toEqual(['a']);
  });
});
