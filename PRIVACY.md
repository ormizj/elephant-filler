# Privacy policy — Elephant Filler

Last updated: 23 December 2026

Elephant Filler is a browser extension that fills in job application forms. It
was called Chromium Filler until version 1.0.0. It has no server, no account, and no analytics. Everything it knows is stored on the
device it is installed on.

## What it stores, and where

All of the following is kept in `chrome.storage.local` on your own machine:

- **Your profile** — the values you enter in Options to fill forms with: name,
  email address, phone number, city, address, links, expected salary, and the answers in any fields
  of your own you add (for example years of experience or notice period).
- **Your documents** — the CV and cover letter you upload, stored as files so
  they can be attached to a site's file input during a fill.
- **The answers it remembers** — when you answer a question on a form the extension
  recognised, it keeps your answer for that question: a link to one of your saved
  details if it is one, or else the answer itself, word for word. That covers short
  answers, longer text, choices from a list and tick boxes, whatever the question was
  about — so if a form asks about your salary or your health and you answer, that
  answer is kept too. With it goes what it needs to recognise the question again: its wording and,
  where needed, the box's name, its section, its options or the site, plus the site
  you first answered it on. Your edits to a saved cover letter or additional
  information are not kept, and neither is anything typed on a page where it
  recognised nothing or into a form it leaves alone (below). The pill names what it
  just remembered, with an Undo.
- **Your job queue** — the URLs of postings you have added, each
  with a timestamped history of its status (new or done).
- **Your settings**, and — only if you set up sync — the Google OAuth client ID
  and secret you created in your own Google Cloud project, the sign-in tokens Google
  returns for it, and the email address of the connected account.

None of this is transmitted to the author of this extension, and none of it is
transmitted to any third party, with the three exceptions below.

## The only three times this extension leaves your device

**1. The application you submit.** The extension fills form fields on the page;
it never submits a form. When you press the site's own submit button, the details
in the form are sent to that site, exactly as they would be if you had typed them
in yourself. That site's own privacy policy governs what happens next.

**2. Sync, if you turn it on.** Sync is off unless you set it up, and setting it
up means creating an OAuth client in your own Google Cloud project and pasting
its ID and secret into the options page. This extension ships no OAuth client of
its own, and the author has no access to your Google account or to anything you
sync.

When enabled, sync keeps your browsers the same by writing your extension data —
your job queue, your details, the answers it remembers and the questions they fill,
your CV and cover letter, and your settings — to a hidden per-application folder in
your own Google Drive, using the `drive.appdata` scope. That scope gives the extension
no visibility of any other file in your Drive. It also asks Google for the account's
email address, to show you which account is connected. **The OAuth client and its
sign-in tokens are never synced**, and neither are the settings that belong to one
browser: the on/off switch, the "Sync this browser" and "Sync automatically" switches,
and where the pill and the review card sit. Options → Sync lists exactly what syncs
and what stays. Sync runs when you press "Sync now", once at browser startup, and —
with "Sync automatically" on (the default) — a few seconds after anything that syncs
changes on this browser, and when you open Options. A sync that
fails because Google cannot be reached is tried again until it gets through.

**3. Exchange rates, if you keep a salary.** When a form asks for your expected salary
in another currency than the one you saved, or you pick a currency to convert to in Options, the
extension fetches the day's exchange rates from [frankfurter.dev](https://frankfurter.dev),
at most once a day. The request
is the same for everyone — the whole table of rates — and carries nothing about you,
your salary, the currencies involved or the page. Like any website, the service sees the
IP address the request comes from. The conversion is done on your device. With no salary
saved, no request is ever made.

## Reading web pages

The extension requests access to all sites because job applications are not on a
fixed list of domains: employer career pages, in-house systems and applicant
tracking systems live on arbitrary domains, and a job board frequently hands you
off to an employer domain that is not known until the link is followed.

In practice, on a page you open — including forms embedded in it from another
site, as applicant tracking systems often do — the extension looks at the page's
form inputs, their labels and the questions written beside them, and fills the
ones it recognises from your own saved details, unless you have switched it off
(the switch in the toolbar popup or on its card). When you finish typing an answer
into one of those inputs, it reads the answer back to learn from it, as described
above. It never fills or learns from login and sign-up forms, search boxes, payment
card fields or one-time codes, and it never submits anything. Nothing it reads on a
page is sent to the author or to any third party; what it remembers leaves your device
only through your own sync, if you set it up.

It does not read your browsing history and does not monitor your activity.

## What is never collected

No analytics, no telemetry, no crash reporting, no advertising identifiers, no
tracking of any kind. The author receives nothing.

## Your control over the data

Everything is on your device and yours to remove:

- Options → Profile holds your details, your CV and cover letter, and every answer it
  remembers; any of them can be changed or removed there.
- Options → Questions lists the questions it fills with your details and the ones it
  leaves to you, and any of them can be removed.
- Options → Queue → Postings removes one posting or many. Options → Sync exports a
  backup file of everything first if you want a copy.
- Options → Settings → "Remember what you answer" stops it remembering anything new,
  and "Remember tick boxes" does the same for tick boxes alone.
- If you sync, a removal is recorded so your other browser removes the item too; that
  record is dropped after 90 days.
- Uninstalling the extension deletes all of its local storage.
- If you enabled sync, the synced copy lives in your own Google Drive; revoke the
  extension's access in your Google Account settings and delete the app folder
  through Drive's "Manage apps" settings.

## Selling and sharing

Your data is not sold or transferred to third parties. It is not used or
transferred for any purpose unrelated to filling in job application forms. It is
not used or transferred to determine creditworthiness or for lending purposes.

## Changes

Material changes to this policy will be published in this file in the repository,
with the date above updated.

## Contact

Questions, or a privacy problem to report: open an issue at
<https://github.com/ormizj/elephant-filler/issues>, or email ormizj@gmail.com.

The buttons in Options → Help → Feedback open a draft of either one, with the extension's
version and your browser and system names filled in. The extension sends nothing itself:
you see the whole draft, and it goes only if you send it. An issue on GitHub is public.
