---
description: "Always-on: show UI mockups (max 2 rounds) before building user-facing changes, review PRs with a different model family at mid/fast tier (never flagship), cap review-fix loops at 2-3 rounds, and never silently fall back when a review model fails."
paths:
  - ".claude/**"
  - ".github/**"
---

# UX mockups and cross-model review

Five rules for agent-driven work. They cap the loops that burn the most time and quota, and they stop an agent from reporting a review that never ran.

## UI mockups first, max 2 rounds

For a user-facing UI or interaction change, show the owner side-by-side HTML prototypes or screenshots **before** dispatching implementation code. Include the **current screen** next to the proposals.

- Never offer a single option when the design direction is open. Show at least two.
- **At most 2 mockup rounds.** After round 2, lock a decision or escalate to the owner. Do not keep iterating on polish.
- Record the chosen option in the ticket's **Decisions** comment ([step 2](../../docs/autonomous-pr-workflow.md#2-batch-the-upfront-decisions)) so implementation does not re-ask.

## Cross-model review, never a flagship model

Review and audit a PR with a **different model family** than the one that implemented it, to reduce shared blind spots.

| Implemented by | Reviewed by |
| --- | --- |
| Claude | Gemini / Antigravity, mid or fast tier |
| Antigravity | Claude, mid or fast tier |

**Never use a flagship or top-tier model for review** (for example Opus, Carbon, or top Orchestrator tiers). Always use a mid or fast tier (for example Sonnet, Neon, Hydrogen) in review loops.

## Screenshot gate before review or merge

- Before requesting cross-model review or owner merge approval on a UI PR, the PR body must already have the rendered `pr-screenshots` Before/After table. It is mandatory, not optional ([merge-guard](merge-guard.md#evidence)).

## Convergence cap: 2 to 3 rounds

Cap review ↔ fix loops at **2 to 3 iterations**. If the PR has not converged by then, stop and escalate to the human owner with what is still open. Do not burn quota on a fourth round.

## No silent downgrade or fallback

- Write down your own judgment **before** asking the independent reviewer, so the review checks you instead of anchoring you.
- If the requested review model or tool fails (quota, 503, unavailable), report the **exact error** immediately. Never fall back to a different model and present it as the requested review.
- A substitute may run only if the owner approves it, and the report must name it as a substitute.
