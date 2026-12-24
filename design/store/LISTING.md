# Chrome Web Store submission — paste-ready copy

Everything the dashboard asks for, in dashboard order. Item ID
`ibdmodmpbhmemofnmgilhgealaeipkmd`. Last checked against the code at 1.0.0
(22 December 2026).

The public page: <https://chromewebstore.google.com/detail/elephant-filler-job-appli/ibdmodmpbhmemofnmgilhgealaeipkmd>.
The store redirects there from the ID alone, so the link outlives another change of name.

Limits: description 16,000 characters; single purpose and each permission
justification 1,000; test instructions 500. Every block below fits.

---

## Package

Upload `../../chromium-filler-v1.0.5-store.zip`.

**Not** `../../chromium-filler-v1.0.5.zip` — that one nests everything under a
`chromium-filler/` folder for GitHub / "Load unpacked", and the store does not
descend into a wrapper. `npm run package` builds both, and fails loudly if
the store archive has no `manifest.json` at its root.

The store zip is also built unminified (`npm run build:store`). Minified code is
allowed — obfuscation is what the policy bans — but Chrome's own review-process
page names "hard-to-review code" as a thing that draws extra scrutiny, and this
extension already asks for `<all_urls>`. The reviewer gets the code as authored.

The title ("Elephant Filler: Job Applications") and the short summary under it come from
the package (`name` and `description` in `manifest.config.ts`), so they change only with
an upload. The store icon is uploaded by hand: `store-icon-128.png`
in this folder, a copy of `public/icons/icon-128.png`.

---

## Store listing

### Category

**Workflow & Planning**

### Language

**English**

### Description

```
Elephant Filler fills in job application forms with your saved details, CV included. Then it stops and shows you what it did. You check it over and press the site's own Submit button.

It never submits anything for you.

HOW IT WORKS

1. Save your details and your CV once, in Options.
2. Open a job posting on any site. There is nothing to set up per site.
3. Every question it recognises is filled in. When more questions appear, such as a form behind "Apply now" or the next page of a long one, those are filled too. Forms that Greenhouse, Lever and other systems embed in a company's page are included.
4. A small pill in the corner says how much was filled. Press it to see every question on the page: filled, worth a look, or new.
5. Check it over and submit on the site yourself.

IT REMEMBERS YOUR ANSWERS

Answer a question it does not know, and the next form that asks the same question gets the same answer, on any site. "Notice period", "Are you over 18?" and "Which languages do you speak?" are each answered by hand only once.

The pill names each thing it remembers, with an Undo beside it. Empty a box it filled, and it stops filling that question. A detail you saved in Options is never overwritten from a page.

It matches questions exactly. "Name" under "Reference 1" is never mixed up with "Name" under "Reference 2", and where it is not sure, it leaves the box for you.

Every remembered answer is listed in Options, where you can edit or remove it.

YOU CAN CHOOSE WHAT FILLS A BOX

Click into a box on a form and a small button appears beside it. Press it to pick one of your details or answers. The choice is remembered for the next form.

IT HANDLES THE AWKWARD FORMS

- Phone numbers split into a country code, a prefix and the rest
- Drop-down lists the site drew itself
- Names in two scripts: keep a Latin spelling beside your name in Hebrew, Cyrillic or another script
- A cover letter as text or as a file, whichever the form asks for
- A CV upload that redraws itself: your file goes in once, not over and over

IT KNOWS WHAT TO LEAVE ALONE

Login and sign-up forms, search boxes, card numbers and one-time codes are never filled. Neither is a box that already has something in it, or one you have typed in.

A QUEUE FOR YOUR JOB LINKS

Paste any block of text and every link in it joins your queue, without duplicates. Start the queue and it keeps a few postings open at a time (two, unless you change it). Close one, or press Next, and it is marked done and the next one opens. Stop whenever you like and carry on later from the same place.

The Postings list can be filtered by status, site, date or batch, so you can open, finish or remove many at once.

SYNC BETWEEN TWO BROWSERS (OPTIONAL)

Your details, answers, CV, cover letter, job list and settings can be kept the same in two browsers, through a hidden folder in your own Google Drive. You set it up with a Google client you create yourself, and Help has a step-by-step guide. Nothing is sent until you connect. You can also move everything by hand with a backup file.

YOUR DATA STAYS WITH YOU

Everything is stored in your own browser. There is no account to create, no server and no analytics. Your data leaves your browser in only two ways: in the forms you submit yourself, and to your own Google Drive if you turn on sync.

Open source: https://github.com/ormizj/elephant-filler
```

### Screenshots (1280x800, up to 5)

In this folder, in listing order. Remove the old ones first.

1. `screenshot-1-filled.png` — a filled posting with the review card open
2. `screenshot-2-remembers.png` — an answer it just remembered, with Undo
3. `screenshot-3-field-menu.png` — choosing what fills a box
4. `screenshot-4-queue.png` — a posting the queue opened, 9 of 60 done
5. `screenshot-5-answers.png` — the answers it keeps, in Options

`screenshot-6-queue-options.png` (the queue in Options) is a spare.

### Additional fields

- **Homepage URL:** https://github.com/ormizj/elephant-filler
- **Support URL:** https://github.com/ormizj/elephant-filler/issues

### Promo tiles

- Small, 440x280: `promo-small.png`
- Marquee, 1400x560: `promo-marquee.png`

Regenerate all of them with `npm run build && npm run screenshots`. The screenshots
are captures of the *built* extension in real Chromium, on an invented employer's
posting (`demo/posting.html`), so they cannot drift from the UI.

---

## Privacy tab

### Single purpose

```
Elephant Filler fills in job application forms with details the user has saved, and shows the user a review of what it filled. It never submits a form. Every other feature serves that purpose: remembering the answers the user types is how it fills questions it did not know, the queue decides which posting to open and fill next, and the optional sync keeps the user's saved details and job list the same in their other browser.
```

### Permission justifications

**storage**

```
Stores the user's own data on their device: the details and answers used to fill forms, the CV and cover letter files, which form questions each answer fills (remembered from what the user answered), the job queue and the settings. This is all the extension keeps. There is no server and no account.
```

**unlimitedStorage**

```
The CV and cover letter are kept as files in chrome.storage.local so they can be attached to a site's upload box when a form is filled. A PDF CV and a cover letter together can exceed the default quota in ordinary use.
```

**identity**

```
Used only for the optional Google Drive sync, which does nothing until the user sets it up. chrome.identity.launchWebAuthFlow signs in with an OAuth client the user creates in their own Google Cloud project and enters in the options page; the extension ships no client of its own. It asks for the drive.appdata scope, a hidden folder for this app alone, so it cannot see any other file in the user's Drive, and for the account's email address, to show which account is connected. What syncs is the user's own extension data: details, answers and the questions they fill, CV and cover letter, job list and settings. The OAuth client and its tokens are never synced.
```

**alarms**

```
Used only for the optional Google Drive sync. When a sync fails because the network or Google is unavailable, one alarm is set to try that sync again a few minutes later, since the service worker is stopped while idle. It is cleared as soon as a sync succeeds. No alarm is ever set otherwise.
```

**Host permission (`<all_urls>`)**

```
Job applications are not on a fixed list of sites. They are on employers' own career pages, small in-house systems and applicant tracking systems on custom domains, and a job board often sends the user to a domain not known until the link is followed. No list of match patterns would cover them.

The script runs in every frame because forms are often embedded from another domain (Greenhouse, Lever, iCIMS).

On a page it reads form inputs and the question text beside them, fills those it recognises from the user's saved details, and remembers an answer when the user finishes typing it, if the page is a form it recognised. The user can turn that off. It never fills login or sign-up forms, search boxes, card fields or one-time codes, and never submits a form. Nothing read on a page goes to the developer or any third party; remembered answers leave the device only through the user's own Google Drive sync, if set up.
```

There is no `tabs` justification any more: the permission was removed after 0.5.0 was
rejected for it. If the dashboard still shows the box, uploading the package clears it.

### Are you using remote code?

**No, I am not using remote code.** Everything that executes is in the package.

### Data usage — tick these

- **Personally identifiable information** — the details the user saves (name,
  email, phone, address), the CV and cover letter, and the answers it remembers.
- **Website content** — the wording of form questions, kept with the answer that
  fills each, so they can be recognised again.
- **Web history** — the queue stores the URLs of job postings the user added, with
  the times their status changed. The site a question was first answered on is kept
  beside it.
- **Authentication information** — only if the user sets up sync: the OAuth client ID
  and secret they enter, and the sign-in tokens Google returns, stay on their device.
- **Health information** and **Financial and payment information** — nothing asks for
  either, but an answer the user gives on a form is kept word for word, and employers
  ask about disabilities and salary. Card fields are never filled or remembered.

Not ticked: personal communications, location, user activity.

"User activity" is left unticked on purpose: it covers monitoring clicks,
keystrokes, scrolling and the like. The extension reads only an answer the user has
committed into a form input (the `change` event when they leave it) — never
keystrokes, mouse movement or browsing activity.

### Certifications — tick all three

- I do not sell or transfer user data to third parties, outside of the approved
  use cases
- I do not use or transfer user data for purposes that are unrelated to my item's
  single purpose
- I do not use or transfer user data to determine creditworthiness or for lending
  purposes

All three are true: nothing leaves the device except to the user's own Google
Drive, if they configure their own sync. Filled forms are submitted by the user, on the
site, never by the extension.

### Privacy policy URL

```
https://github.com/ormizj/elephant-filler/blob/main/PRIVACY.md
```

`PRIVACY.md` is in the repo root. Commit and push it before submitting — the
reviewer opens this URL, and it has to say what this page says.

---

## Test instructions

No account is needed. The pages are this repo's own fixtures, on GitHub Pages: keep Pages
enabled and the paths stable. Renaming the repo moves them, with no redirect.

```
No login needed.
1. Open the extension's Options > Profile. Enter a name, email and phone, and save. Under Documents, choose any PDF as the CV.
2. Open https://ormizj.github.io/elephant-filler/test/fixtures/sample-form.html
Your details and CV are filled in. Press the pill, bottom right, to review.
3. Open https://ormizj.github.io/elephant-filler/test/fixtures/sites/questions.html
Type "1 month" in Notice period, press Tab: the pill says "Remembered". Reload: it is filled.
It never submits.
```

---

## Distribution

- **Visibility:** Public (since 1.0.0; unlisted before)
- **Regions:** all
- Not for a Chrome OS device only; no Google Analytics.

---

## Two things to know

**The name.** It was Chromium Filler until 1.0.0. Google's branding rules keep its
trademarks out of extension names, and Chromium is one, so it was changed before the
listing went public. Elephant: it never forgets an answer. Evernote's logo is an elephant
too, a head in profile on green, so keep ours facing front.

**The extension ID and sync.** The ID above is fixed and permanent. Anyone
setting up sync creates an OAuth client whose redirect URI is bound to it, so
this is the ID to document. Google ends the sign-in of a test-only Cloud project after
seven days; the in-app guide says to press Publish app to avoid it.
