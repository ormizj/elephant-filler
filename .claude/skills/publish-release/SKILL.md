---
name: publish-release
description: Release a new version of Elephant Filler - test, build, hand over the Chrome Web Store zip, confirm that version is live in the store, then publish the matching GitHub release with notes and delete the leftover zips. Use whenever the user asks to publish, cut, ship or make a release, release a new version, put the latest version on GitHub releases, check whether a version is live in the Chrome Web Store, says the store approved it, or runs /publish-release, with or without a version number. Not for a plain commit and push (push-main) or for only building the zips (npm run package).
argument-hint: "[version]"
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git fetch:*), Bash(git tag:*), Bash(git branch:*), Bash(git rev-parse:*), Bash(git rev-list:*), Bash(git ls-remote:*), Bash(git merge-base:*), Bash(git worktree:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(gh auth status:*), Bash(gh release:*), Bash(npm run test:run:*), Bash(npm run test:e2e:*), Bash(npm run package:*), Bash(unzip:*), Bash(shasum:*), Bash(curl:*)
---

# publish-release — the Chrome Web Store first, then GitHub

A version is released when the Chrome Web Store serves it. GitHub follows: its release
is published only once the store shows that same version live, so the two never
disagree. The user uploads to the store by hand and Google reviews it, which can take
days, so one release is usually **two runs** of this skill:

- **Part A** tests, builds, sets the version and hands over the store zip. It stops there.
- **Part B**, once the store has it, publishes GitHub, proves it, and cleans up.

The repo is **public**. npm dependencies are left alone: an upgrade is its own change,
not part of a release.

## 1. Check the starting point

In parallel: `git status --porcelain`, `git branch --show-current`, `gh auth status`,
`git fetch origin --tags`. Then `git rev-list --left-right --count origin/main...HEAD`.

- Not on `main`, or behind/diverged from `origin/main`: report it and stop. Never
  force, and leave the pull or rebase to the user.
- Changed tracked files, or untracked files under `src/` or `public/`: they would be in
  the zip but not in the commit. List them and ask whether to commit them first.
- Any other untracked file: mention it and carry on. Never `git add -A` in this skill;
  a stray file would go public.

## 2. See where the release stands

```bash
# X: the version in the code
node -p "require('./package.json').version"
# LIVE: what the Chrome Web Store serves right now (public, no login)
curl -fsS "https://clients2.google.com/service/update2/crx?response=updatecheck&prodversion=140.0.0.0&acceptformat=crx2,crx3&x=id%3Dibdmodmpbhmemofnmgilhgealaeipkmd%26uc" | grep -oE '<updatecheck[^>]*' | grep -oE ' version="[0-9.]+"'
# What GitHub has. Not `gh release view`: it ignores pre-releases.
gh release list --exclude-drafts --limit 10 --json tagName,isPrerelease,isLatest,publishedAt
# RC, the release commit: the one that set the version to X
git log -1 --format='%H %s' -G"^ *version: '" -- manifest.config.ts
# Code that ships and changed after RC
git log --oneline <RC>..HEAD -- src public manifest.config.ts vite.config.ts package-lock.json
```

If the store check gives no version, try again, then look at
<https://chromewebstore.google.com/detail/ibdmodmpbhmemofnmgilhgealaeipkmd>. If neither
answers, you do not know what is live: say so and do not go on to Part B.

| X on GitHub | LIVE | Do |
| --- | --- | --- |
| no | equals X | **Part B** for X |
| no | below X, nothing shipped changed since RC | X is prepared and waiting for the upload or Google's review. Make sure `chromium-filler-v<X>-store.zip` exists (`npm run package` if not), give the **A3 hand-over** with its links, and stop |
| no | below X, shipped code changed since RC | Ask whether X was already uploaded. If so, give the A3 hand-over without a zip (never rebuild X from newer code) and stop. If not, **Part A** with the next patch, since a number should mean one build |
| no | above X | The store is ahead of this code. Report it and stop |
| yes | any | **Part A** with the next patch if shipped code changed since RC; otherwise there is nothing to release |

A version the user names replaces "the next patch". It has to be above both X and LIVE,
because the store refuses anything else.

## Part A — prepare it for the store

### A1. Test and build

Note `git rev-parse HEAD`, then one after another, because the E2E loads the `dist/`
that packaging leaves:

```bash
npm run test:run
npm run package -- <version>
npm run test:e2e
```

Packaging typechecks, and writes the version into `package.json`, `package-lock.json`,
`manifest.config.ts` and `design/store/LISTING.md`.

Any failure stops the release. Show the output; do not skip tests, retry until green, or
fix code as part of releasing. Restore the four files (`git restore -- <the four>`;
step 1 made sure they held nothing else).

Then make sure the code held still: HEAD is the one you noted, and `git status
--porcelain` shows nothing new besides the four files. Another session may work in this
folder while the tests run. If it moved, the zip is of older code: start over.

### A2. Commit and push the version

```bash
git add package.json package-lock.json manifest.config.ts design/store/LISTING.md
git commit -m "Release <version>"      # plus the Co-Authored-By trailer the harness gives
git push origin main
```

Only those four files: this commit is how Part B finds exactly what the store got.
No tag and no GitHub release yet.

### A3. Hand over

For a version just prepared, and for one still waiting from an earlier run. **A run that
ends with the version not live always gives the dashboard link, written out as a URL**,
never just "upload it to the store". Give the user:

- **Upload and submit**: <https://chrome.google.com/webstore/devconsole> → Elephant
  Filler → Package → Upload new package → Submit for review, with the full path of
  `chromium-filler-v<version>-store.zip`. If it was already submitted, the same page
  shows where the review stands;
- **What is live now**, the public page:
  <https://chromewebstore.google.com/detail/elephant-filler-job-appli/ibdmodmpbhmemofnmgilhgealaeipkmd>;
- anything in `design/store/LISTING.md` or `PRIVACY.md` that needs pasting, if
  permissions, data handling or the listing changed since LIVE;
- that the version is **not released yet**, and to run `/publish-release` again once the
  store has approved it.

Then stop. Keep the zips, since the upload needs one. Do not wait or poll.

## Part B — publish it on GitHub

Only when step 2 has just shown LIVE equal to X. The user saying it was approved is a
reason to check, not a replacement for the check.

### B1. Build the zip from the release commit

What goes on GitHub has to be the code the store got, which is RC, not whatever is
newest.

- Nothing shipped changed since RC: `npm run package` in the repo.
- Otherwise build RC in a separate checkout in the scratchpad, leaving the user's folder
  alone: `git worktree add --detach <scratch>/rc <RC>`, then there `npm ci` and
  `npm run package`. Copy `chromium-filler-v<X>.zip` out and
  `git worktree remove --force <scratch>/rc`. Tell the user which newer commits wait for
  the next version.

Check it: `unzip -p <zip> chromium-filler/manifest.json | grep '"version"'`.

If tag `v<X>` is already on GitHub (`git ls-remote --tags origin "v<X>^{}"`), an earlier
run was interrupted: reuse it if it is RC, otherwise stop. Never move or delete a tag,
since someone may have fetched it.

### B2. Write the notes

Read every commit from the last GitHub release's tag to RC, bodies included
(`git log v<last>..<RC>`), and write the notes to a file in the scratchpad.

They are for someone who uses the extension, so describe what they will notice, in plain
words, grouped under a few headings. Leave out refactors, tests, store copy and internal
docs. Compare the two ends rather than retelling the log: something added and later
removed in between never happened, and something users relied on that is gone deserves a
line. When commits are vague, check `README.md` for what is true now.

End with:

```markdown
## Install

[Chrome Web Store](https://chromewebstore.google.com/detail/elephant-filler-job-appli/ibdmodmpbhmemofnmgilhgealaeipkmd), or download `chromium-filler-v<version>.zip` below, unzip it, and pick the `chromium-filler` folder with **Load unpacked** on `chrome://extensions` (Developer mode on).

**Full changelog**: https://github.com/ormizj/elephant-filler/compare/v<last>...v<version>
```

### B3. Show it and ask once

Show the version, that the store has it live, the commit, the zip's name and size, and
the full notes. Say that publishing also deletes every packaged zip in the project, the
`-store.zip` included. Then ask for a yes. On a no, stop. If only the notes need
changing, change them and show them again.

### B4. Publish

```bash
git tag -a v<X> -m "Release <X>" <RC>
git push origin v<X>
gh release create v<X> <path to chromium-filler-v<X>.zip> \
  --verify-tag --latest --title v<X> --notes-file <notes file>
```

Attach only that zip; the `-store.zip` is for the store alone. If a command fails, stop
and report; running the skill again picks up from the tag.

### B5. Prove it was released

A command that exited 0 is not proof. Look at both places the way a stranger would,
signed out, and check the file they would get. `D` is a new empty scratchpad folder:

```bash
V=<X>; D=<empty folder>; ZIP=chromium-filler-v$V.zip; REPO=ormizj/elephant-filler

# The store: run the LIVE check from step 2 again. It must say V.
# GitHub's latest release, no login used
curl -fsS "https://api.github.com/repos/$REPO/releases/latest" | grep -E '"(tag_name|html_url|draft|prerelease)"'
# The tag on GitHub is RC, and main on GitHub contains it
git ls-remote --tags origin "v$V^{}"
git fetch origin && git merge-base --is-ancestor <RC> origin/main && echo "on main"
# The public download is the zip that was built, with the right version inside
curl -fsSL -o "$D/$ZIP" "https://github.com/$REPO/releases/download/v$V/$ZIP"
shasum -a 256 <built zip> "$D/$ZIP"
unzip -p "$D/$ZIP" chromium-filler/manifest.json | grep '"version"'
```

All of these must hold: the store serves V; GitHub's latest release is `vV`, not a draft
or pre-release; the tag is RC and on `main`; the two SHA-256 values match; the
downloaded manifest says V.

GitHub can take a moment, so on a miss wait about 15 seconds and try again, up to three
times. If something still does not hold, say exactly which check failed and what was
shown, keep the zips, and skip B6. Never report a release on the strength of B4 alone.

### B6. Clean up

Only once B5 passes. From the repo root:

```bash
rm -f chromium-filler-v*.zip && rm -rf .pkgtmp
```

This removes every packaged zip, older versions too. They are git-ignored build output
and can be rebuilt from their commit. One exception: if a newer version is already
prepared and waiting for the store, keep its `-store.zip`. Leave `dist/`: it may be
loaded in the browser with "Load unpacked", and deleting it would break that copy.

### B7. Report

Say the version is released and what proved it (live in the store, latest on GitHub, the
download matches the build), with both links, and how many zips were deleted.
