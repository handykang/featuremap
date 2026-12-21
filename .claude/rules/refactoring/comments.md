---
description: "Write no comments. Express intent with names, extraction, types, and tests. Only directives and one-line pointers to external-constraint docs are allowed."
paths:
  - "**/*.{ts,tsx,js,jsx,mjs,cjs}"
---

# Comments

**Do not write comments.** If code seems to need an explanation, it is not clear enough yet. Express it in this order instead:

1. Rename (function, variable, type, file).
2. Extract an explaining variable or function. Show ordering dependencies through function boundaries and call order.
3. Make it a type (discriminated union, branded type, `readonly`, `satisfies`).
4. Pin it with a test (boundaries, branches, regressions). Let the test name say *why*: it is an executable comment that fails when it becomes wrong.
5. Put the reason for a decision in the commit message or PR body, not next to the code.

## External constraints: a doc, plus a one-line pointer

The only exception is a constraint you cannot change: a browser or OS bug, an external SDK/API quirk, a payment or auth provider's rules, a legal requirement. Explain it in `docs/constraints/<doc>.md` (source, symptom, how our code handles it, how to verify, when it can be removed) and leave exactly one line in the code:

```ts
// See: docs/constraints/safari-autofill-double-input.md
```

- The line is exactly `See: docs/constraints/<doc>.md` (optional `#anchor`). Any extra sentence makes it a normal comment.
- The target doc must exist.
- Your own code's circumstances (design intent, ordering dependencies, rejected alternatives) are not external constraints. They go into names, types, tests, and commits.

## Warning comments ("do not remove", "IMPORTANT", "careful")

Do not just delete them. Move the constraint they protect first.

- If true: move it into a test named after the constraint, or a type/runtime check, then delete the comment. If it is an external constraint, turn it into the pointer above.
- If you cannot confirm it: keep it and list it in the PR body under "Remaining warning comments" as `file:line — content`.
- If it is already false: delete it.

## Directives are not comments

- `oxlint-disable…` / `eslint-disable…` with a reason (`-- <reason>`). Before disabling a correctness rule (`react/exhaustive-deps`, `react/no-array-index-key`, type-assertion rules), see if the code can be fixed instead.
- `@ts-expect-error <reason>` (never `@ts-ignore`), `/// <reference …>`
- `prettier-ignore` and similar formatter ignores, `istanbul|c8 ignore`, `@vitest-environment`, `/*#__PURE__*/`, bundler magic comments
- License headers

## Never

- Commented-out code: delete it; git has the history.
- TODO / FIXME: move it to an issue.
- Comments that repeat the code or a name, step narration (`// 1. load`), section banners.
- TSDoc on code that is not published as a library: let signatures, types, and names carry the contract.

## Enforcement (recommended)

A per-file comment-count ratchet (fails when a file's count goes up, new files start at 0) catches regressions without forcing a big-bang cleanup. Lower the baseline whenever comments are removed. Run `/no-comments` before opening a PR.
