import { parseArgs } from 'node:util'
import {
  FeatureMapValidationError,
  formatIssue,
  loadFeatureMap,
  type FeatureMapDocument,
  type ValidationIssue,
} from '@featuremap/schema'
import { requirePath, type CliIo } from '../io.js'

function summarize(doc: FeatureMapDocument) {
  return {
    name: doc.meta.name,
    currentVersion: doc.meta.currentVersion,
    flows: doc.flows.length,
    cards: doc.flows.reduce((total, flow) => total + flow.cards.length, 0),
    edges: doc.flows.reduce((total, flow) => total + flow.edges.length, 0),
    versions: doc.versions.length,
  }
}

function reportFailure(issues: ValidationIssue[], json: boolean, io: CliIo): number {
  if (json) {
    io.stdout(`${JSON.stringify({ valid: false, issues }, null, 2)}\n`)
  } else {
    io.stderr(`✗ ${issues.length} issue${issues.length === 1 ? '' : 's'} found\n`)
    for (const issue of issues) io.stderr(`  - ${formatIssue(issue)}\n`)
  }
  return 1
}

export async function validateCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { json: { type: 'boolean', default: false } },
  })
  const target = requirePath(positionals, 'validate')

  try {
    const doc = await loadFeatureMap(target)
    const summary = summarize(doc)
    if (values.json) {
      io.stdout(`${JSON.stringify({ valid: true, summary, issues: [] }, null, 2)}\n`)
    } else {
      io.stdout(
        `✓ valid: ${summary.name} (current ${summary.currentVersion}) — ${summary.flows} flows, ${summary.cards} cards, ${summary.edges} edges, ${summary.versions} versions\n`,
      )
    }
    return 0
  } catch (error) {
    if (error instanceof FeatureMapValidationError) return reportFailure(error.issues, values.json, io)
    throw error
  }
}
