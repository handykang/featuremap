import { findUse, type Card, type CardChange, type Flow, type Meta } from '@featuremap/schema/browser'

export const MISSING_FIELD_LABEL = '미확인'

export interface AgentContextInput {
  meta: Meta
  flow: Flow
  card: Card
  targetVersion: string
  baseVersion: string | null
  cardChange?: CardChange
}

function formatText(value: string | undefined): string {
  return value && value.trim().length > 0 ? value : MISSING_FIELD_LABEL
}

function formatWho(card: Card, meta: Meta): string {
  const who = card.conditions?.who
  if (!who || who.length === 0) return MISSING_FIELD_LABEL
  return who.map((key) => meta.audiences[key]?.label ?? key).join(', ')
}

function formatList(values: string[] | undefined): string {
  return values && values.length > 0 ? values.map((v) => `\`${v}\``).join(', ') : MISSING_FIELD_LABEL
}

function formatTransitions(flow: Flow, cardId: string): {
  incoming: string[]
  outgoing: string[]
} {
  const cardById = new Map(flow.cards.map((candidate) => [candidate.id, candidate]))
  const describe = (id: string, label?: string) => {
    const other = cardById.get(id)
    const use = findUse(flow, id)
    const ref = use ? `reused flow \`${use.flow}\`` : other?.code ? `${other.code} (${other.title})` : (other?.title ?? id)
    return label ? `${ref} — "${label}"` : ref
  }
  return {
    incoming: flow.edges
      .filter((edge) => edge.to === cardId)
      .map((edge) => describe(edge.from, edge.label)),
    outgoing: flow.edges
      .filter((edge) => edge.from === cardId)
      .map((edge) => describe(edge.to, edge.label)),
  }
}

export function formatCardAgentContextMarkdown(input: AgentContextInput): string {
  const { meta, flow, card, targetVersion, baseVersion, cardChange } = input
  const titlePrefix = card.code ? `${card.code} · ` : ''
  const flowBreadcrumb = flow.group ? `${flow.group} / ${flow.title}` : flow.title
  const transitions = formatTransitions(flow, card.id)

  const lines: string[] = [
    `# ${meta.name} — ${titlePrefix}${card.title}`,
    `- Flow: ${flowBreadcrumb} (\`${flow.id}\`)`,
    `- Card ID: \`${card.id}\``,
    `- Version: \`${targetVersion}\`${baseVersion ? ` (compared to \`${baseVersion}\`)` : ''}`,
    `- Lifecycle: \`${card.lifecycle?.status ?? MISSING_FIELD_LABEL}\`${card.lifecycle?.since ? ` · since \`${card.lifecycle.since}\`` : ''}`,
  ]

  if (cardChange) {
    lines.push(`- Diff Status: \`${cardChange.type}\``)
  }

  lines.push(
    '',
    '## 5W1H Entry Conditions',
    `- Who (누가): ${formatWho(card, meta)}`,
    `- When (언제): ${formatText(card.conditions?.when)}`,
    `- Where (어디서): ${formatText(card.conditions?.where)}`,
    `- What (무엇을): ${formatText(card.conditions?.what)}`,
    `- Why (왜): ${formatText(card.conditions?.why)}`,
    `- How (어떻게): ${formatText(card.conditions?.how)}`,
    `- If Blocked: ${formatText(card.conditions?.ifBlocked)}`,
    '',
    '## Agent & Code Context',
    `- routes: ${formatList(card.agent?.routes)}`,
    `- codeRefs: ${formatList(card.agent?.codeRefs)}`,
    `- guards: ${formatList(card.agent?.guards)}`,
    `- testRefs: ${formatList(card.agent?.testRefs)}`,
    '',
    '## Flow Transitions',
    `- Incoming: ${transitions.incoming.length > 0 ? transitions.incoming.join('; ') : MISSING_FIELD_LABEL}`,
    `- Outgoing: ${transitions.outgoing.length > 0 ? transitions.outgoing.join('; ') : MISSING_FIELD_LABEL}`,
  )

  return lines.join('\n')
}

export function formatCardAgentContextJson(input: AgentContextInput): string {
  const { meta, flow, card, targetVersion, baseVersion, cardChange } = input
  const transitions = formatTransitions(flow, card.id)
  const payload = {
    project: meta.name,
    version: targetVersion,
    ...(baseVersion ? { comparedTo: baseVersion } : {}),
    flow: {
      id: flow.id,
      title: flow.title,
      ...(flow.group ? { group: flow.group } : {}),
    },
    card: {
      id: card.id,
      ...(card.code ? { code: card.code } : {}),
      title: card.title,
      ...(card.subtitle ? { subtitle: card.subtitle } : {}),
      ...(card.lifecycle ? { lifecycle: card.lifecycle } : {}),
      conditions: {
        who: card.conditions?.who ?? MISSING_FIELD_LABEL,
        when: formatText(card.conditions?.when),
        where: formatText(card.conditions?.where),
        what: formatText(card.conditions?.what),
        why: formatText(card.conditions?.why),
        how: formatText(card.conditions?.how),
        ifBlocked: formatText(card.conditions?.ifBlocked),
      },
      agent: {
        routes: card.agent?.routes ?? [],
        codeRefs: card.agent?.codeRefs ?? [],
        guards: card.agent?.guards ?? [],
        testRefs: card.agent?.testRefs ?? [],
      },
      transitions,
      ...(cardChange ? { diff: cardChange } : {}),
    },
  }
  return JSON.stringify(payload, null, 2)
}
