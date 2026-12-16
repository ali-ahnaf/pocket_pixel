---
name: gmail-parse-script
description: Write the `guidanceHint` for a vault Gmail watcher from a sample bank or alert email, so the AI extractor turns that email into a transaction correctly. Use when the user gives a sample email (or describes one) and wants it parsed, or asks for a parse script for a Gmail watcher.
---

# Gmail watcher guidance hint

This repo has no parse-script mechanism. An earlier `parseScript` (user-authored JS run in `node:vm`) was removed. Do not write a `parse(email)` function.

A matching email is turned into a transaction by an AI extractor. The only thing a user authors per watcher for it is an optional free-text `guidanceHint`. This skill writes that hint, plus the watcher's `subjectFilter` when useful. Watchers can also have email templates (regex built from a sample body, no AI), which are a separate feature. See "Templates" below.

## How it works

The app is offline-first: no API server, no Google OAuth, no Pub/Sub. Gmail is read on the phone over IMAP (`imap.gmail.com:993`) with a Gmail app password, kept in the OS secure store.

1. `GmailService.sync` (`packages/app/src/services/gmail.service.ts`) runs when the app opens or the user pulls to refresh. For each watched folder (a Gmail label is an IMAP folder) it reads mail newer than the last sync. `matchWatcher` picks a listener by folder and `subjectFilter` (case-insensitive substring; a listener with a filter beats a catch-all one for the same folder).
2. A match is stored as a pointer in `PendingGmailExpense`: `gmailMessageId` (Gmail's `X-GM-MSGID`), `vaultId`, `subject`, `guidanceHint`, `transactionDay`. The email body is not stored.
3. When the user reviews the pending item, the app re-fetches the message over IMAP (`GmailService.fetchContent`) and decodes it with `parseRawMessage` in `packages/app/src/lib/gmail/message.ts`. The result has `from`, `subject`, `bodyText` and `emailDate`. `bodyText` is already decoded and HTML-stripped.
4. `extractTransactionFromEmail` in `packages/app/src/lib/ai/gmail-extractor.ts` runs on the phone with the user's own OpenRouter key and model (via `AiService`). It sends `{ referenceDate, email, availableTags, guidance }` to the model and validates the reply.

Contracts live in `packages/shared/src/contracts/` (`vault-watchers.ts` and the pending-expense and AI contracts): `VaultGmailWatcherDto`, `SetVaultGmailWatcherInput`, `AiExtractResultDto`, `ParsedEmailDto`. Setup steps for the app password are in `packages/app/README.md`.

## What the extractor already does

Read `EXTRACTOR_INSTRUCTIONS` in `gmail-extractor.ts` before writing a hint. Do not repeat these in the hint:

- amount is the transaction amount only, not balance, limit, points or reference numbers; thousands separators stripped
- type: spent, debited, purchase, withdrawn, paid mean `expense`; credited, received, deposit, refund, salary mean `income`
- title is the merchant or payee, falling back to "Bank transaction"
- tagIds are picked from the user's tags, `[]` if none fit
- non-transactions (OTP, promo, statement, balance-only) return `matched: false` and are skipped
- `isCreditCard` is set by the model; when true and the watcher has a `transactionDay`, the billing day replaces the date (`applyTransactionDay`)

Output is validated into `ParsedEmailDto`: non-empty `title`, finite `amount > 0`, `type` of `income` or `expense`, `tagIds` filtered to real tag ids, `date` as `yyyy-mm-dd`.

## Dates

- `referenceDate` is the email's date (RFC 2822 `Date` header or ISO), converted to a local `yyyy-mm-dd` by `toReferenceDate`, falling back to today if missing or unparsable.
- The model returns `date` as `yyyy-mm-dd`. If it is not a real calendar date (for example `2026-02-30` or `10/01/2026`), validation falls back to `referenceDate`.
- Guidance may shift the date, for example "book on the 1st of next month" for a billing cycle. Relative dates are computed from `referenceDate`, never from today. Phrase date hints that way.

## Process

1. Get the sample. Ask for the raw email (from, subject, body text, date) if not given. Never invent wording that is not in the sample. If it contains real account numbers or personal data, flag that pasting it into chat is an exposure and ask for a redacted version.
2. Decide whether a hint is needed at all. If the defaults above already handle the email, say so and return an empty hint. Do not pad.
3. Write a short hint only for what the defaults miss. Typical cases:
   - the wrong number sits near the amount (for example a fee or foreign-currency figure next to the billed amount)
   - the title should be a specific field (for example "use the text after 'at'")
   - type is ambiguous (for example a card refund that should count as income)
   - the date should follow a rule (billing cycle, value date instead of send date)
   - a fixed tag preference
4. Quote the exact words from the sample the hint relies on. Plain sentences, no markup, as short as possible.
5. If several vaults share one label, suggest a `subjectFilter` (case-insensitive substring of the subject) so each listener fires on its own emails.

## Templates

A listener can also have email templates (`packages/app/src/lib/gmail/email-template.ts`, edited in `TemplateFlow.tsx`). A template is a real email body with placeholders such as `{amount}`, `{date}` and `{merchant}`. During sync, a template match logs the transaction straight away with no AI call, and only unmatched emails go to the review queue and the AI extractor. A hint does not apply to template matches. If a bank email has a fixed layout, mention that a template may fit better than a hint.

## Verifying

- Dry run: `TestExtractSheet` (`packages/app/src/components/settings/TestExtractSheet.tsx`), opened from the listener editor, takes a pasted sample plus the hint currently typed and shows an `AiExtractResultDto`. It runs on the phone with the user's own OpenRouter key, so only the user can run it. Ask them to paste the result.
- Unit tests: `extractTransactionFromEmail` and `applyTransactionDay` are covered in `packages/app/src/tests/ai.service.test.ts`, and sync and listener matching in `packages/app/src/tests/gmail.service.test.ts`. Run `npm run test:app -- ai.service` from the repo root. Extend them only if you change extractor code, which this skill does not do.
- The model output is not deterministic, so never claim a hint "works". Say what it is meant to do and ask for the dry-run result.

## Delivering

Hand back the hint text, the suggested `subjectFilter` if any, and one line saying which phrase in the sample each part of the hint relies on. The user pastes the hint into the listener editor (`ListenerSheet`). Do not change extractor code, the prompt or the shared contracts as part of this skill.
