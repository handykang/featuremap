import type { Flow, Meta } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import {
  formatCardAgentContextJson,
  formatCardAgentContextMarkdown,
  MISSING_FIELD_LABEL,
} from '../src/model/agent-context'

const meta: Meta = {
  name: 'Shopfront',
  lang: 'en',
  frame: 'phone',
  currentVersion: '1.2.0',
  columns: [{ key: 'web', label: 'Web', kind: 'web' }],
  audiences: { guest: { label: 'Guest', tone: 'neutral' } },
  staleAfterDays: 30,
}

const flow: Flow = {
  id: 'login',
  title: 'Login',
  group: 'Account',
  cards: [
    {
      id: 'login-form',
      code: 'L1',
      title: 'Login form',
      conditions: { who: ['guest'], when: 'Signed out.' },
      agent: { routes: ['/login'], guards: ['redirectIfAuth'] },
    },
    {
      id: 'login-social',
      code: 'L3',
      title: 'Social login',
    },
  ],
  edges: [{ from: 'login-form', to: 'login-social', label: 'Social' }],
}

describe('agent context formatters', () => {
  it('formats Markdown with explicit 미확인 placeholders for missing 5W1H fields', () => {
    const markdown = formatCardAgentContextMarkdown({
      meta,
      flow,
      card: flow.cards[0]!,
      targetVersion: '1.2.0',
      baseVersion: '1.1.0',
      cardChange: { flowId: 'login', id: 'login-form', title: 'Login form', type: 'changed' },
    })

    expect(markdown).toContain('# Shopfront — L1 · Login form')
    expect(markdown).toContain(`- Why (왜): ${MISSING_FIELD_LABEL}`)
    expect(markdown).toContain('`/login`')
    expect(markdown).toContain('`redirectIfAuth`')
    expect(markdown).toContain('L3 (Social login)')
  })

  it('formats valid JSON with diff metadata and transitions', () => {
    const json = formatCardAgentContextJson({
      meta,
      flow,
      card: flow.cards[1]!,
      targetVersion: '1.2.0',
      baseVersion: null,
    })
    const parsed = JSON.parse(json) as {
      card: { conditions: { who: string; ifBlocked: string }; transitions: { incoming: string[] } }
    }

    expect(parsed.card.conditions.who).toBe(MISSING_FIELD_LABEL)
    expect(parsed.card.conditions.ifBlocked).toBe(MISSING_FIELD_LABEL)
    expect(parsed.card.transitions.incoming).toEqual(['L1 (Login form) — "Social"'])
  })
})
