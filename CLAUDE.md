# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) or any other agentic AI's such as Gemini/Codex/Copilot/etc when working with code in this repository.

## Commands

All commands run from the repo root (npm workspaces).

```bash
# Dev
npm run dev:app          # Expo dev server
npm run dev:ios          # build and run the iOS app

# Build
npm run build:shared     # rebuild shared package, REQUIRED after editing packages/shared/src
npm run build            # build all workspaces

# Tests
npm run test:app                              # Jest (app unit tests)
npm run test:app -- tags.service              # run a single test by name/path
```

In `packages/app`: `npm run typecheck` (tsc) and `npm run lint` (expo lint). Formatting is enforced with Prettier (`npx prettier --write <file>`, `singleQuote`, `trailingComma: all`, `printWidth: 200`).

## Architecture

npm-workspaces monorepo with two packages:

- `packages/app`: offline-first Expo / React Native app. All data lives in SQLite on the device; there is no API server.
- `packages/shared` (`@expense-tracker/shared`): DTOs in `src/contracts/`, imported by the app. Never redefine these DTOs locally; rebuild with `npm run build:shared` after changes.

### App layering

Screen → service → repository → entity.

- Screens live in `src/app/` (Expo Router), shared UI in `src/components/`, design tokens in `src/theme.ts`. Screens never run SQL directly; they call services.
- Services (`src/services/*.service.ts`) hold business logic and throw `AppError` (`src/errors/app-error.ts`) for expected failures. Repositories are constructor-injected and default to shared singletons, so services are unit-testable. Singletons are exported from `services/index.ts` and `repositories/index.ts`.
- Repositories (`src/repositories/`) wrap TypeORM.

### Persistence

- TypeORM with the `expo` driver over `expo-sqlite`, configured in `src/db/data-source.ts` (database `pocket_pixel.db`, `migrationsRun: true`, `synchronize: false`).
- Entities live in `src/entities/*.entity.ts`. Register new entities in `data-source.ts`.
- Migrations live in `src/migrations/` and run on the device at startup. Each new migration must be imported and added to the `migrations` array in `data-source.ts`. Prefer soft delete; follow the pattern of the repository you are editing.
- Tests swap the data source for an in-memory better-sqlite3 one (`src/tests/test-data-source.ts`, mapped in `jest.config.js`).

### Other

- The development environment must work on Linux, macOS and Windows. Keep scripts and tooling cross-platform.
- Never run Maestro (`maestro` or `packages/app/.maestro/run.sh`) unless the user explicitly asks for it. Verify with Jest, typecheck and lint instead.
- Test data: `packages/app/mock-backup.sqlite` holds sample data. After restoring it, sign in as `demo@example.com` with password `Password123!` (test-only account, also listed in `packages/app/.maestro/README.md`).
- Gmail import (IMAP with a Gmail app password, no OAuth), SMS listeners, notifications and AI parsing live under `src/lib/`. Gmail setup is in `packages/app/README.md`.
- Deploy: `.github/workflows/ci-cd.yml` builds shared and runs app tests on push/PR; on push to `main` it tags a release and attaches an Android APK built on EAS.
