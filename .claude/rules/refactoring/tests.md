---
description: "How to write and maintain the unit and E2E tests that make refactoring safe (Vitest / Testing Library / Playwright)."
paths:
  - "**/*.{test,spec}.{ts,tsx}"
  - "**/__tests__/**/*.{ts,tsx}"
  - "**/e2e/**/*.ts"
---

# Tests

Tests are the safety net for refactoring. Written for Vitest + Testing Library + Playwright; with Jest, read `vitest/*` as `jest/*`. Only rules a person or agent must judge are here; the linter covers the rest.

- **If a test needs a huge Provider or mock setup, fix the code under test, not the test.** Inject side effects (`fetch`, `Date.now`, global stores) via props, arguments, or Context; move logic into pure functions or custom hooks tested without React.
  Exception: framework entry points (router root, app bootstrap) stay a thin boundary and may be left out of unit tests.

- **Pin the current time, randomness, time zone, locale, and env vars.** Use `vi.setSystemTime`, `TZ=UTC`, seeds. Production code calls an injected clock, not `Date.now()` / `new Date()` directly.
  Exception: the clock wrapper itself and log timestamps.

- **Unit tests run without network or real timers.** Use MSW and fake timers. When E2E keeps catching the same failure, move that check into a unit test of the module.

- **Every test builds its own fixtures and passes in any order.** Use `beforeEach` or factories; no mutable shared state outside `describe` (check with `sequence.shuffle`).
  Exception: fixtures that are surely immutable or expensive may be shared with `Object.freeze` / `as const` and torn down in `afterAll`.

- **No `.skip`, `.only`, commented-out tests, or always-failing tests.** Do not merge on red.
  Exception: `it.todo` for an intended but unimplemented test.

- **Do not hide flaky tests behind retries.** Remove the timing or network dependency, or delete the test. Locally, retries are 0. Wait for async UI with `findBy*` / `waitFor`.
  Exception: a temporary retry while tracking the cause, linked to an issue and removed before merge.

- **Every test decides pass/fail with `expect`.** No tests that rely on reading console output; treat `console.error` during a test as a failure in the setup file.
  Exception: custom assertion helpers registered with the `expect-expect` rule.

- **One `it` checks one concept, with a behavior-describing title and arrange / act / assert blocks separated by blank lines.** At most 5 `expect` per `it` (`toEqual`/`toMatchObject` count as one); variants of one concept go in `it.each`.
  Exception: closely related properties of one concept (rendered title + button state) may share an `it`; inline snapshots only for small output.

- **Tests follow the same lint and strict tsconfig as production.** No `any`; keep mocks typed with `vi.mocked`. Extract helpers (`renderWithProviders`, `makeUser()`) once setup repeats in two or three tests.
  Exception: no performance work on test helpers; do not design a test DSL up front.

- **Beyond the happy path, table-test the boundaries with `it.each`.** Empty collections, 0, negatives, empty strings, `NaN`, month/year ends, the last page. When you find a bug, test the neighboring functions too.
  Exception: inputs the type system already rules out.

- **Use coverage to find unexecuted branches, and add a regression test to every bug fix.** A branch that is always true/false is a suspected algorithm error.
  Exception: generated code, type declarations, and story files are excluded.

- **Do not gate on coverage numbers.** Coverage reports are for finding untested areas. If fixing tests takes longer than fixing product code, the tests are coupled to implementation details.
  Exception: a "never drop below current" ratchet is a team choice.

- **For a new external library, add a learning test** that asserts the patterns you actually use (config, defaults, error shape) and runs on dependency upgrades.
  Exception: use MSW or a separate tag when it needs network.

- **For code that can throw, start with the test that forces the throw.** Use `toThrow` / `rejects.toThrow`, and assert on error code or fields (`expect.objectContaining({ code })`), not message strings.
  Exception: a separate unit test that checks the message format itself.

- **For concurrent code, verify the synchronous pure logic first,** then make concurrency limits and delays injectable and run with 1 / N / random delays (jiggle) to expose races.
  Exception: jiggle is a no-op in production builds; React `StrictMode` double invocation is useful shaking.

- **Test risk first, not every public function.** Complex calculations, state transitions, parsing, and view-model mapping get tests even for trivial inputs; plain accessors and prop pass-through do not.
  Exception: markup with accessibility or regression history keeps its render tests.
