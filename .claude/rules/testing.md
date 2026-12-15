---
trigger: always_on
---

# Testing

Read and follow this rule whenever you modify application code.

## Don't break the tests

Production code and its tests are coupled. A change that looks self-contained can
still break behaviour an existing test depends on (a redirect, a thrown error, a
storage write, a route shape, etc.). So:

- **Before editing a file, find the tests that exercise it.** Look for:
  - App: `packages/app/src/tests/*.test.ts` (Jest).
  - Search for the file/symbol you're touching across the test directories — a test
    may cover it indirectly (e.g. a repository change affecting a service test).
- **After editing, run the affected tests** and confirm they still pass:
  - `npm run test:app` (or `npm run test:app -- <name>` for a single suite).
- **If a change breaks a test, fix it deliberately:**
  - First decide whether the test caught a real regression. If so, **fix the code**,
    not the test. Don't loosen assertions or delete the test to make it pass.
  - Only change the test when the behaviour it asserts is intentionally changing —
    and update the assertion to match the new, correct behaviour.
- A behaviour change that touches a flow under test (auth, redirects, error
  surfacing, persistence) **must** keep its unit coverage green before the work
  is considered done.

## When adding behaviour, add/extend coverage

If you add a new branch or side effect to a tested module, add or extend a test
that exercises it, following the existing conventions in the matching test file.
