import { describe, it, expect } from 'vitest';
import { REPO_URL, environmentLine, githubUrl, mailtoUrl, readEnvironment } from './feedback';
import { FEEDBACK_EMAIL } from './feedbackEmail';
import { FEEDBACK_HELP, FEEDBACK_KINDS } from './help';

const LINE = 'Elephant Filler 1.0.0 · Chrome 143 · macOS';

/** What the far side decodes: `+` is left alone, as a mail app leaves it. */
function params(url: string): Record<string, string> {
  return Object.fromEntries(url.slice(url.indexOf('?') + 1).split('&').map((pair) => {
    const at = pair.indexOf('=');
    return [pair.slice(0, at), decodeURIComponent(pair.slice(at + 1))];
  }));
}

describe('environmentLine', () => {
  it('names the version, the browser and the system', () => {
    expect(environmentLine({ version: '1.0.0', browser: 'Chrome 143', os: 'macOS' })).toBe(LINE);
  });

  it('leaves out what is not known', () => {
    expect(environmentLine({ version: '1.0.0' })).toBe('Elephant Filler 1.0.0');
    expect(environmentLine({ version: '1.0.0', os: 'Android' })).toBe('Elephant Filler 1.0.0 · Android');
  });
});

describe('readEnvironment', () => {
  it('takes the browser\'s own brand over Chromium and the made-up one', () => {
    const brands = [
      { brand: 'Not_A Brand', version: '99' },
      { brand: 'Chromium', version: '143' },
      { brand: 'Google Chrome', version: '143' },
    ];
    expect(readEnvironment({ userAgent: '', userAgentData: { brands, platform: 'macOS' } }))
      .toEqual({ browser: 'Google Chrome 143', os: 'macOS' });
  });

  it('says Chromium when that is all there is', () => {
    const brands = [{ brand: 'Not;A=Brand', version: '8' }, { brand: 'Chromium', version: '143' }];
    expect(readEnvironment({ userAgent: '', userAgentData: { brands, platform: '' } }))
      .toEqual({ browser: 'Chromium 143', os: undefined });
  });

  it('falls back to the user agent string', () => {
    const agent = (system: string, tail = '') =>
      `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36${tail}`;
    expect(readEnvironment({ userAgent: agent('Linux; Android 10; K') }))
      .toEqual({ browser: 'Chrome 137', os: 'Android' });
    expect(readEnvironment({ userAgent: agent('Windows NT 10.0; Win64; x64', ' Edg/137.0.0.0') }))
      .toEqual({ browser: 'Edge 137', os: 'Windows' });
    expect(readEnvironment({ userAgent: 'something else' })).toEqual({ browser: undefined, os: undefined });
  });
});

describe('the drafts', () => {
  it.each(FEEDBACK_KINDS)('open a new issue in this repo, filled in (%s)', (kind) => {
    const url = githubUrl(kind, LINE);
    expect(url.startsWith(`${REPO_URL}/issues/new?`)).toBe(true);
    const sent = params(url);
    // No `labels`: GitHub answers 404 to a user who may not set one.
    expect(Object.keys(sent)).toEqual(['title', 'body']);
    expect(sent.title).toBe(FEEDBACK_HELP[kind].draftTitle);
    expect(sent.body).toContain(FEEDBACK_HELP[kind].draftBody);
    expect(sent.body).toContain(LINE);
  });

  it.each(FEEDBACK_KINDS)('open a mail to the author, filled in (%s)', (kind) => {
    const url = mailtoUrl(kind, LINE);
    expect(url.startsWith(`mailto:${FEEDBACK_EMAIL}?`)).toBe(true);
    const sent = params(url);
    expect(Object.keys(sent)).toEqual(['subject', 'body']);
    expect(sent.subject).toContain('Elephant Filler');
    // Mail bodies break lines with CRLF.
    expect(sent.body).not.toMatch(/[^\r]\n/);
    expect(sent.body.replace(/\r\n/g, '\n')).toContain(FEEDBACK_HELP[kind].draftBody);
    expect(sent.body).toContain(LINE);
  });

  it('carry characters a URL would otherwise eat', () => {
    const odd = 'a & b # c "d" + 100% = é';
    expect(params(githubUrl('idea', odd)).body).toContain(odd);
    expect(params(mailtoUrl('idea', odd)).body).toContain(odd);
    // A `+` for a space reaches a mail draft as a plus sign.
    expect(mailtoUrl('idea', LINE)).not.toContain('+');
  });
});
