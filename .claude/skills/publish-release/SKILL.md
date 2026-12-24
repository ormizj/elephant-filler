---
name: publish-release
description: Release a new version of Elephant Filler - commit everything as a release, test and package it, hand over the Chrome Web Store zip with the dashboard link, wait for the user to say it is up for review, then publish the matching GitHub release. Use whenever the user asks to publish, cut, ship or make a release, release a new version, or put the latest version on GitHub releases, says they uploaded the zip, submitted it to the store or that it is up for review, or runs /publish-release, with or without a version number. Not for a plain commit and push (push-main) or for only building the zips (npm run package).
argument-hint: "[version]"
allowed-tools: AskUserQuestion, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git fetch:*), Bash(git tag:*), Bash(git branch:*), Bash(git rev-parse:*), Bash(git rev-list:*), Bash(git ls-remote:*), Bash(git merge-base:*), Bash(git worktree:*), Bash(git add:*), Bash(git restore:*), Bash(git commit:*), Bash(git push:*), Bash(gh auth status:*), Bash(gh release:*), Bash(npm run test:run:*), Bash(npm run test:e2e:*), Bash(npm run package:*), Bash(unzip:*), Bash(shasum:*), Bash(curl:*), Bash(open -R:*)
---

# publish-release — commit, zip, store, then GitHub

One run, five steps:

1. Commit everything as a new release, if there is something to release.
2. Hand over the store zip and the link to upload it.
3. Wait while the user uploads it to the Chrome Web Store.
4. Wait for the user to say it is up for review.
5. Publish the same version on GitHub.

**The gate is the user's word that the version is up for review.** Only they can see the
dashboard. Google's approval comes later and is not waited for. Until that word nothing
leaves this machine: no push, no tag, no GitHub release, because the repo is **public**
and an upload that fails should leave no trace there.

npm dependencies are left alone: an upgrade is its own change.

## 0. See where the release stands

Read-only. First `git branch --show-current`, `git status --porcelain`,
`gh auth status`, `git fetch origin --tags`, then
`git rev-list --left-right --count origin/main...HEAD`. Not on `main`, behind or diverged
from `origin/main`, or signed out of `gh`: report it and stop. Being ahead is fine. Never
force, and leave a pull or rebase to the user.

```bash
# X: the version in the code
node -p "require('./package.json').version"
# What GitHub has. Not `gh release view`: it ignores pre-releases.
gh release list --exclude-drafts --limit 10 --json tagName,isPrerelease,isLatest,publishedAt
# LIVE: what the Chrome Web Store serves now (public, no login)
curl -fsS "https://clients2.google.com/service/update2/crx?response=updatecheck&prodversion=140.0.0.0&acceptformat=crx2,crx3&x=id%3Dibdmodmpbhmemofnmgilhgealaeipkmd%26uc" | grep -oE '<updatecheck[^>]*' | grep -oE ' version="[0-9.]+"'
# RC, the release commit: the one that set the version to X
git log -1 --format='%H %s' -G"^ *version: '" -- manifest.config.ts
# SHIPPED: what goes in the zip and changed since RC, committed or not, new files included
git diff --name-only <RC> -- src public manifest.config.ts vite.config.ts package-lock.json
git ls-files --others --exclude-standard -- src public
```

| X on GitHub | SHIPPED | Do |
| --- | --- | --- |
| yes | something | **Step 1** with the next patch |
| yes | nothing | There is nothing to release. Say so and stop; if other files changed (docs, tests), offer `push-main` |
| no | nothing | X is prepared already. If the user has just said it is up for review, or LIVE equals X, go to **step 5**; otherwise **step 2** |
| no | something | Unless the user has said so, ask whether X was already uploaded. Yes: carry on with X as in the row above, and the newer work waits for the next version. No: **step 1** with the next patch, since one number should mean one build |

A version the user names replaces "the next patch". It must be above both X and LIVE; the
store refuses anything else. If the store check gives nothing, say LIVE is unknown and
carry on: it is only a guard here.

## 1. Commit everything into the release

Everything in the working tree goes in, untracked files too. Look through
`git status --porcelain` and `git diff HEAD`, and read new files, both to write the commit
message and because it all goes public. If something should not (a key, personal data,
stray output), ask about that file before going on. Otherwise list what goes in and
continue without asking.

Note `git rev-parse HEAD`, then one after another, because the E2E loads the `dist/` that
packaging leaves:

```bash
git add -A
npm run test:run
npm run package -- <version>
npm run test:e2e
```

Packaging typechecks, builds both zips, and writes the version into `package.json`,
`package-lock.json`, `manifest.config.ts` and `design/store/LISTING.md`.

**Any failure stops the release.** Show the output; do not skip tests, retry until green,
or fix code as part of releasing. Take the bump back with
`git restore -- package.json package-lock.json manifest.config.ts design/store/LISTING.md`.
It restores from the index, which `git add -A` filled before the bump, so the user's own
edits to those files survive. Say that their work is staged and not committed.

Then make sure the code held still, since another session may work in this folder while
the tests run. HEAD is the one you noted, and `git diff --name-only` with
`git ls-files --others --exclude-standard` name nothing but those four files. If anything
else moved, the zips do not match what would be committed: take the bump back and start
this step again.

```bash
git add package.json package-lock.json manifest.config.ts design/store/LISTING.md
git commit -m "Release <version>: <what changed, in a few words>"
```

Use the repo's style (`git log`): plain words about the effect, body bullets when there is
more than one part, plus the Co-Authored-By trailer the harness gives. This commit is RC.
**Do not push it yet.**

## 2. Hand over the zip

Step 1 left both zips in the repo root. When resuming, use them if they are there;
otherwise build them as in **Building from RC** below. Check the one to upload:
`unzip -p chromium-filler-v<X>-store.zip manifest.json | grep '"version"'`.

Write the GitHub notes now (see **The notes**), so one answer from the user covers both.
Then run `open -R <full path of the store zip>`, which shows it in Finder ready to drag,
and give the user, in the reply itself:

- **The file**: the full path of `chromium-filler-v<X>-store.zip`. Not the zip without
  `-store`; the store rejects that one.
- **Where it goes**: <https://chrome.google.com/webstore/devconsole> → Elephant Filler →
  Package → Upload new package → Submit for review.
- **Anything to paste** from `design/store/LISTING.md` or `PRIVACY.md`, if the listing,
  permissions or data handling changed since the last release. Say so if nothing did.
- **The full release notes** for GitHub.
- That once they say it is up for review, this is published on GitHub with those notes and
  the zips in the project are deleted.

## 3–4. Wait for the user

Ask with AskUserQuestion, naming the version: "Is <X> up for review in the Chrome Web
Store?"

- **It's up for review**: step 5. If they also corrected the notes, change them first; no
  second approval is needed.
- **Not yet**: stop here, keeping the commit and zips. Tell them to say "it's up for
  review" or run `/publish-release` when it is, in this session or another.
- **Something went wrong**: find out what. A missing field in the dashboard needs no new
  build: help with it and ask again. If the package itself was refused, the fix is a
  change of its own, released afterwards as the next patch.

Only the user's answer moves this on. Do not poll the store, do not take "uploaded" for
"submitted" (an upload is a draft until Submit for review is pressed), and do not take an
unanswered question for a yes. The one other proof is LIVE equal to X.

## 5. Publish on GitHub

If this run did not start at step 1, write the notes now unless they were already shown,
and show them in the reply before publishing.

The zip on GitHub has to be the code the store got: RC, not whatever is newest. Use
`chromium-filler-v<X>.zip` from step 1, or build it as below if it is missing.

```bash
git merge-base --is-ancestor <RC> origin/main || git push origin <RC>:main
git tag -a v<X> -m "Release <X>" <RC>
git push origin v<X>
gh release create v<X> chromium-filler-v<X>.zip \
  --verify-tag --latest --title v<X> --notes-file <notes file>
```

- Pushing `<RC>:main` keeps commits made after the release out of it. If the push is
  rejected, stop and report; never force.
- If tag `v<X>` exists already (`git rev-parse "v<X>^{}"`, and
  `git ls-remote --tags origin "v<X>^{}"`), an earlier run was interrupted: reuse it if it
  is RC, otherwise stop. Never move or delete a tag, since someone may have fetched it.
- Attach only that zip. The `-store.zip` is for the store alone.
- If a command fails, stop and report. Running the skill again picks up from there.

### Prove it

A command that exited 0 is not proof. Look the way a stranger would, signed out. `D` is a
new empty folder in the scratchpad:

```bash
V=<X>; D=<empty folder>; ZIP=chromium-filler-v$V.zip; REPO=ormizj/elephant-filler

curl -fsS "https://api.github.com/repos/$REPO/releases/latest" | grep -E '"(tag_name|html_url|draft|prerelease)"'
git ls-remote --tags origin "v$V^{}"
git fetch origin && git merge-base --is-ancestor <RC> origin/main && echo "on main"
curl -fsSL -o "$D/$ZIP" "https://github.com/$REPO/releases/download/v$V/$ZIP"
shasum -a 256 "$ZIP" "$D/$ZIP"
unzip -p "$D/$ZIP" chromium-filler/manifest.json | grep '"version"'
```

All must hold: the latest release is `vV`, not a draft or pre-release; the tag is RC and on
`main`; the two SHA-256 values match; the downloaded manifest says V. GitHub can take a
moment, so on a miss wait about 15 seconds and try again, up to three times. If something
still does not hold, say which check failed and what it showed, and keep the zips.

### Clean up and report

Only once every check holds, from the repo root:

```bash
rm -f chromium-filler-v*.zip && rm -rf .pkgtmp
```

This removes older versions' zips too: they are git-ignored and can be rebuilt from their
commit. Leave `dist/`, which may be loaded in the browser with "Load unpacked".

Report that the version is on GitHub and what proved it, with the
[release](https://github.com/ormizj/elephant-filler/releases/latest) and
[store](https://chromewebstore.google.com/detail/elephant-filler-job-appli/ibdmodmpbhmemofnmgilhgealaeipkmd)
links and how many zips were deleted. Say plainly that the store version is **in review,
not live yet**, unless LIVE says otherwise. If newer work is waiting for the next version,
mention it.

If Google later rejects the version, GitHub already has it. The fix goes out as the next
patch; the published release and its tag stay as they are.

## The notes

Read every commit from the last GitHub release's tag to RC, bodies included
(`git log v<last>..<RC>`), and the diff where a message is vague. Write the notes to a file
in the scratchpad.

They are for someone who uses the extension, so describe what they will notice, in plain
words: one line that sums it up, then a few headings. Leave out refactors, tests, store
copy and internal docs. Compare the two ends rather than retelling the log: something added
and later removed in between never happened, and something users relied on that is gone
deserves a line. Check `README.md` for what is true now.

End with (drop the bracketed remark about Google if LIVE already equals X):

```markdown
## Install

[Chrome Web Store](https://chromewebstore.google.com/detail/elephant-filler-job-appli/ibdmodmpbhmemofnmgilhgealaeipkmd) (this version arrives there once Google has reviewed it), or download `chromium-filler-v<X>.zip` below, unzip it, and pick the `chromium-filler` folder with **Load unpacked** on `chrome://extensions` (Developer mode on).

**Full changelog**: https://github.com/ormizj/elephant-filler/compare/v<last>...v<X>
```

## Building from RC

For a zip that is missing when resuming:

- Nothing in SHIPPED: `npm run package` in the repo, with no version.
- Otherwise the folder holds newer code, so build RC apart from it:
  `git worktree add --detach <scratch>/rc <RC>`, then there `npm ci` and
  `npm run package`. Copy both zips to the repo root and
  `git worktree remove --force <scratch>/rc`.
