/**
 * Help → Feedback: the drafts its buttons open.
 *
 * The extension sends nothing — PRIVACY.md promises that the author receives
 * nothing — so each button is a plain link to a draft the user reads, edits and
 * sends: a new GitHub issue, or a mail in their own mail app. A draft carries its
 * template and `environmentLine`, and never anything from the profile, the
 * answers, the queue or sync.
 */

import { FEEDBACK_EMAIL } from './feedbackEmail';
import { FEEDBACK_HELP, type FeedbackKind } from './help';

export const REPO_URL = 'https://github.com/ormizj/elephant-filler';

export interface Environment {
  version: string;
  browser?: string;
  os?: string;
}

/** The parts of `navigator` read here; TypeScript's DOM library has no `userAgentData`. */
export interface AgentSource {
  userAgent: string;
  userAgentData?: { brands: Array<{ brand: string; version: string }>; platform: string };
}

/** "Elephant Filler 1.0.0 · Google Chrome 143 · macOS", without what is not known. */
export function environmentLine(env: Environment): string {
  return [`Elephant Filler ${env.version}`, env.browser, env.os].filter(Boolean).join(' · ');
}

export function readEnvironment(nav: AgentSource): Omit<Environment, 'version'> {
  return {
    browser: brandOf(nav) ?? browserOf(nav.userAgent),
    os: nav.userAgentData?.platform || osOf(nav.userAgent),
  };
}

/** The browser's own name; "Chromium" is listed by every one of them, and one brand is made up. */
function brandOf(nav: AgentSource): string | undefined {
  const real = (nav.userAgentData?.brands ?? []).filter((b) => !/not.*brand/i.test(b.brand));
  const own = real.find((b) => b.brand !== 'Chromium') ?? real[0];
  return own && `${own.brand} ${own.version}`;
}

function browserOf(agent: string): string | undefined {
  const edge = /\bEdgA?\/(\d+)/.exec(agent);
  if (edge) return `Edge ${edge[1]}`;
  const chrome = /\bChrome\/(\d+)/.exec(agent);
  return chrome ? `Chrome ${chrome[1]}` : undefined;
}

function osOf(agent: string): string | undefined {
  // Android first: its user agent says Linux too.
  if (/Android/.test(agent)) return 'Android';
  if (/Windows/.test(agent)) return 'Windows';
  if (/Mac OS X/.test(agent)) return 'macOS';
  if (/CrOS/.test(agent)) return 'ChromeOS';
  return /Linux/.test(agent) ? 'Linux' : undefined;
}

function draftBody(kind: FeedbackKind, environment: string): string {
  return `${FEEDBACK_HELP[kind].draftBody}\n\n---\n${environment}\n`;
}

/** No `labels`: GitHub answers 404 to anyone who may not set one, so the title says the kind. */
export function githubUrl(kind: FeedbackKind, environment: string): string {
  return `${REPO_URL}/issues/new?${query({
    title: FEEDBACK_HELP[kind].draftTitle,
    body: draftBody(kind, environment),
  })}`;
}

export function mailtoUrl(kind: FeedbackKind, environment: string): string {
  return `mailto:${FEEDBACK_EMAIL}?${query({
    subject: `Elephant Filler: ${FEEDBACK_HELP[kind].title}`,
    body: draftBody(kind, environment).replace(/\n/g, '\r\n'),
  })}`;
}

/** Not `URLSearchParams`: it writes a space as `+`, which a mail app shows as a plus. */
function query(values: Record<string, string>): string {
  return Object.entries(values).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}
