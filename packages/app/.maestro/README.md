# Maestro E2E

Regression flows for the iOS simulator. Accounts are local, so the flows sign up and sign in through the real screens. No flow calls the AI or Gmail features.

Needs JDK 17+ and Maestro: `brew install openjdk@17 mobile-dev-inc/tap/maestro`.

Build and install the app once (and after any native change):

```bash
cd packages/app
npx expo run:ios --configuration Release --device "iPhone 17 Pro"
```

Run everything, or one flow, with the simulator booted:

```bash
packages/app/.maestro/run.sh
packages/app/.maestro/run.sh flows/04-log-expense.yaml
```

Flows run in the order set in `flows/config.yaml` on one install: 01 and 02 start from a clean state, 03 creates `maestro@example.com`, and 04 and 05 reuse that account. Running 04 or 05 alone needs 03 to have run first.

## Test data

`packages/app/mock-backup.sqlite` is a backup with sample data. After restoring it, sign in with:

- Email: `demo@example.com`
- Password: `Password123!`

This is a test-only account. Do not reuse this password anywhere real.

iOS notes: `hideKeyboard` taps the screen and can hit a link, so flows press Enter to dismiss the keyboard (the decimal pad has no Enter key, so flow 04 taps plain text in the sheet instead). The first tap after a scroll can be swallowed, so flow 01 retries it. In a Debug build, the LogBox toast hides sheets from Maestro, so flow 05 dismisses it first; use a Release build to avoid this.
