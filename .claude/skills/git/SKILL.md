---
name: git
description: Branch, commit and PR description rules for the expense tracker (imperative commit messages, main as the base branch, never commit on main), plus the commit workflow. Use when the user says "commit", wants to commit their working changes, asks to create or name a branch, or asks for a PR / pull request description.
---

# Git (expense tracker)

Branch, commit and PR description conventions for this repo, and the steps to commit working changes. Do NOT push unless the user asks. These rules extend `.claude/rules/github.md`, which stays the source of truth for issues and the general commit and PR rules.

## Branches

- Default branch is `main`. Pushes to `main` tag a release and build the Android APK, so never commit directly on it. Create a branch first.
- Name branches by type and a short kebab-case topic: `feat/<topic>`, `fix/<topic>`, `spike/<topic>` (for example `spike/imap-app-password`). `feat/` is the most common prefix in `git branch -a`; for work tied to a GitHub issue, `feat/<issue-number>` is also used (for example `feat/147`).
- No ticket numbers beyond GitHub issue numbers.

## Commits

- Subject is imperative, lowercase, no trailing period: `add privacy policy screen to settings`, not `added` or `adds`. Keep it concise.
- Add a body only when the why is not obvious (a workaround, a platform quirk, a deliberate choice). One or two plain sentences. No bullet lists of file names.
- One logical change per commit. Do not mix unrelated work, and never include code that is not part of the task.
- End the message with the attribution line given in the session's system reminder, when there is one.
- Stage files explicitly, no `git add -A` or `git add .`. Never stage `.env`, credentials, or `.claude/settings.local.json`.
- Plain, professional wording. No emoji, no em dashes.

## Commit steps

1. **Inspect.** Run `git status` and `git diff` (plus `git diff --staged` if anything is staged). If clean, say so and stop.

2. **Branch safety.** If on `main`, create a branch first per the rules above.

3. **Check app code.** If the changes touch `packages/app/src` or `packages/shared`, per `.claude/rules/testing.md` the affected tests must pass before the commit: `npm run test:app` (rebuild with `npm run build:shared` first when `packages/shared/src` changed). If tests were not run in this session, run them or say they were not run. Files edited this session should already be formatted with `npx prettier --write <file>`.

4. **Group.** Split the changes into commits by logical change, in dependency order so each commit builds on its own. Typical groups here:
   - `packages/shared` contracts, then the entity, migration, repository and service that use them, then screens
   - a feature and its tests together
   - Maestro flows (`packages/app/.maestro`) and dev scripts (`scripts/`)
   - `.claude` config and rules

   If a single file holds hunks for two groups, split it with `git add -p` or `git apply --cached`. Show the proposed groups before committing when there is more than one.

5. **Stage and commit.** `git add <paths>` for one group, then commit. Repeat per group, with a message specific to that group. Run `git log --stat -n <count>` at the end to confirm.

## PR descriptions

Follow the PR section in `.claude/rules/github.md`: a descriptive title, a body that says what changed and why, `Closes #123` for related issues, anything reviewers should look at closely, and how it was tested. Base it on the actual change (`git log main..HEAD`, `git diff main...HEAD`). If no scope is available, say what is missing.

Keep it short for small changes: a paragraph for the what and why, then a line for testing. Add sections (Summary, Changes, Testing) only when the PR spans several areas, adds a migration, or changes shared contracts.

End the description with the attribution line given in the session's system reminder, when there is one.

### Example

```md
Settings had no way to read the privacy policy from inside the app. This adds a Privacy policy row under Settings that opens a new screen with the policy text.

Tested with `npm run test:app` and by opening the screen on iOS.
```
