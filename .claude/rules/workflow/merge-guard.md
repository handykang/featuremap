---
description: "Risk-tiered merge guard for agent-driven PRs: high-risk paths are never auto-merged, UI/behavior changes need verification evidence, and domain skills are loaded when their files are edited."
paths:
  - ".github/**"
  - ".claude/**"
  - "**/migrations/**"
---

# Merge guard

Agents may open and babysit PRs. Whether one may **merge** depends on what it touches. These rules, plus the hook templates below, make that automatic. Copy and adjust the path lists to your repo.

## Risk tiers

| Tier | Touches | Agent may |
| --- | --- | --- |
| Low | Copy, styles, docs, tests, isolated components | Merge once required checks pass |
| Medium | Feature logic, API handlers, shared components | Merge once checks pass and `verify` evidence is in the PR body |
| High | `.github/workflows/**`, `.claude/hooks/**`, git hooks, DB migrations, auth, billing, secrets and env config | Open and fix the PR, **never merge**. Leave it for a human |

The tier is the highest one any changed file reaches. When unsure, treat it as the higher tier.

## Evidence

A PR that changes UI or behavior is not ready until its body has a `## Verification` block (see the `verify` skill) with at least one of: before/after screenshots, test or command output, or a DB/state check. Docs-only and refactor-only PRs say so instead.

**Hard gate for visible changes.** A PR that changes anything a user can see (UI, CSS/layout, copy, badges, focus rings, popups, icons, menus, states) is **NOT ready for review or merge** without a rendered `Screen | Before | After | Diff` table (or `Screen | Figma | Before | After | Diff`) in the PR body, with images uploaded to an image-only branch (see the `pr-screenshots` skill). Test output, e2e results or prose do not replace it. The only exception is a concrete blocker (for example a native device is unavailable), written under `Not verified` with the exact error.

> Reminder for coordinators and agents: never soften PR instructions for UI evidence with "가능하면", "if convenient" or "optional". Write it as required.

Enforce it in CI so it does not depend on the agent remembering:

```yaml
# .github/workflows/evidence.yml
name: evidence
on:
  pull_request:
    types: [opened, edited, synchronize, ready_for_review]
jobs:
  evidence:
    if: ${{ !github.event.pull_request.draft }}
    runs-on: ubuntu-latest
    steps:
      - env:
          BODY: ${{ github.event.pull_request.body }}
        run: |
          echo "$BODY" | grep -q '^## Verification' || { echo "PR body needs a ## Verification block"; exit 1; }
          echo "$BODY" | grep -q '❌' && { echo "Verification has failing rows"; exit 1; } || true
```

Workflow files are high-risk, so a human reviews this one too.

## Hook: block agent merges on high-risk paths

`.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [{ "type": "command", "command": ".claude/hooks/merge-guard.sh" }]
      }
    ]
  }
}
```

`.claude/hooks/merge-guard.sh` (needs `jq` and `gh`):

```bash
#!/usr/bin/env bash
set -euo pipefail

cmd=$(jq -r '.tool_input.command // ""')
echo "$cmd" | grep -Eq 'gh +pr +merge|gh +api .*pulls/[0-9]+/merge' || exit 0

pr=$(echo "$cmd" | grep -Eo '[0-9]+' | head -1 || true)
files=$(gh pr diff ${pr:+"$pr"} --name-only)

risky='^(\.github/workflows/|\.claude/hooks/|\.husky/|\.githooks/|.*/migrations/|.*(auth|billing|secrets?)[^/]*/|\.env)'
hit=$(echo "$files" | grep -E "$risky" || true)

if [ -n "$hit" ]; then
  echo "Blocked: this PR touches high-risk paths. A human must merge it." >&2
  echo "$hit" >&2
  exit 2
fi
```

Exit code 2 blocks the tool call and shows the message to the agent. Add the same paths to `CODEOWNERS` and branch protection so the block holds outside the agent too. A hook an agent can edit is only a guardrail, which is why `.claude/hooks/**` is itself high-risk.

## Hook: load the domain skill when its files are edited

Remind the agent to load the matching skill before it edits files of that kind (for example an animation skill such as `make-interfaces-feel-better`, or your Expo animation skill).

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": ".claude/hooks/domain-skill.sh" }]
      }
    ]
  }
}
```

```bash
#!/usr/bin/env bash
set -euo pipefail

file=$(jq -r '.tool_input.file_path // ""')
marker="/tmp/domain-skill-$(echo "$file" | cksum | cut -d' ' -f1)-${CLAUDE_SESSION_ID:-local}"

if echo "$file" | grep -Eq '(animation|motion|transition|\.anim)\.|/animations?/'; then
  [ -e "$marker" ] && exit 0
  touch "$marker"
  echo "Load the animation skill (make-interfaces-feel-better) before editing $file, then retry." >&2
  exit 2
fi
```

It blocks the first edit of each matching file once and lets the retry through, so the agent has to read the skill but is not stuck. Use `exit 0` with the message on stdout if you only want a reminder.
