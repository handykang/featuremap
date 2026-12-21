---
description: "Refactoring principles for TypeScript + React, plus five judgments a linter cannot make."
paths:
  - "**/*.{ts,tsx}"
---

# Refactoring principles (TypeScript + React)

Follow these whenever you change code. Numeric limits (function length, parameter count, magic numbers, nesting) belong in the linter, not here.

1. **When design goals conflict, prefer: tests pass > no duplication > reveals intent > fewest elements.**
2. **Enforce only what a machine can judge (lint, types, numbers).** Vague principles (smells) stay as guidance.
3. **Add small structure freely (well-named functions, components, hooks), but add generalization, extension points, or a one-implementation interface only after a second caller exists.**
4. **Code reads in domain terms, one word per concept.** Only technical concepts use solution-domain names (patterns, data structures).
5. **Delete unused code and commented-out code on sight.** Version control keeps the history.
6. **Keep the public surface minimal** (export only what is needed, `private`/`#`, `readonly`). Do not expose internal structure or mutable collections. Avoid barrel `index.ts` re-exports.
7. **Merge similar code on its third appearance.** Copy-paste within one PR and duplicates that differ only by literals are merged at once. Duplication that must change independently is allowed.
8. **Start from green tests, run `tsc` + tests after every small step, commit when green, revert when red.** Without tests, first write characterization tests in their own commit, or limit yourself to mechanical transformations.
9. **Leave each file you touch one thing better, but never mix behavior changes and refactoring in one commit.** Do not restructure files nobody asked you to change.
10. **Functions that return a value (queries, selectors, render, `useMemo`) do not change observable state.** Side effects show up in a verb name, an event handler, or an effect.

## What a linter cannot judge

- **Do not store derived values.** Anything computable from props/state is computed during render, not synced with `useState` + effect.
- **Convert external input once, at the boundary.** API responses, localStorage, and URL params become internal types in the API layer or a `select`; components use internal types only.
- **Make impossible states unrepresentable.** Use a discriminated union (`status`, `variant`) instead of several `isA`/`isB` booleans or situational optional fields.
- **Keep calculation and validation in pure modules** that do not import React, the framework, or HTTP, and unit-test them there.
- **Name in domain terms, one word per concept.** Booleans use `is/has/should/can`; props use `on*`, implementations `handle*`; a function name says honestly what it does and returns.
