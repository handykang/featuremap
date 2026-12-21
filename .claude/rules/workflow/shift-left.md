---
description: "Always-on: when fixing a bug, issue, CI failure or PR review comment, run the shift-left skill before declaring the fix done. Includes a Claude Code hook template that reminds the agent."
paths:
  - ".claude/**"
  - ".github/**"
---

# Shift left on every fix

Whenever you work on a bug or issue fix, a CI failure fix, or a PR review change request, **follow the `shift-left` skill before you say the fix is done**:

1. Name where the failure was actually caught.
2. Pick the leftmost guard layer (structure → types → lint → hook → test → CI gate → docs).
3. Prove the guard or regression test fails on the pre-fix case.
4. Add the guard to the PR, or open a guard issue for `codebase-gardening`.

Put the result in the PR body as a `## Shift-Left Summary` block.

Do not ship a patch-only fix for a mistake that can repeat. The only exception is a written one-off reason in the summary, backed by a search for a second real case. A typo or a pure copy change needs no guard; say "one-off" with the reason.

## Hook: remind before finishing a fix

Detects fix workflows by branch name (`fix/*`, `bug/*`, `hotfix/*`, `*/fix-*`) or by prompt keywords, and asks for the `shift-left` summary before the agent stops.

`.claude/settings.json`:

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": ".claude/hooks/shift-left-prompt.sh" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": ".claude/hooks/shift-left-stop.sh" }] }
    ]
  }
}
```

`.claude/hooks/shift-left-prompt.sh` (needs `jq`). Adds a reminder to the context when the prompt looks like a fix:

```bash
#!/usr/bin/env bash
set -euo pipefail

prompt=$(jq -r '.prompt // ""')
branch=$(git branch --show-current 2>/dev/null || true)

if echo "$branch" | grep -Eiq '(^|/)(fix|bug|hotfix)[/-]' \
  || echo "$prompt" | grep -Eiq '(fix|bug|regression|review comment|change request|ci fail|버그|수정|리뷰 (코멘트|반영)|이슈)'; then
  echo "This looks like a bug or review fix. Follow the shift-left skill before declaring it done: escape point, leftmost guard layer, proof it fails pre-fix, and a ## Shift-Left Summary in the PR body."
fi
```

`.claude/hooks/shift-left-stop.sh` (needs `jq` and `gh`). Blocks the first stop on a fix branch whose PR body has no summary:

```bash
#!/usr/bin/env bash
set -euo pipefail

input=$(cat)
[ "$(echo "$input" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0

branch=$(git branch --show-current 2>/dev/null || true)
echo "$branch" | grep -Eiq '(^|/)(fix|bug|hotfix)[/-]' || exit 0

body=$(gh pr view --json body -q .body 2>/dev/null || true)
echo "$body" | grep -q '^## Shift-Left Summary' && exit 0

echo "Fix branch without a ## Shift-Left Summary. Run the shift-left skill and add the block to the PR body (or write a one-off reason), then finish." >&2
exit 2
```

`stop_hook_active` stops the loop: the agent is blocked once, then allowed through. Like the merge guard, these files live under `.claude/hooks/`, which is high-risk, so an agent cannot loosen them on its own. To enforce it for everyone, add a CI check that greps the PR body for `^## Shift-Left Summary` on `fix/*` branches, the same way the `evidence` check does in [`merge-guard.md`](merge-guard.md#evidence).
