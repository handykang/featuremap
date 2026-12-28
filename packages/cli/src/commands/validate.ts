import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  FeatureMapValidationError,
  formatIssue,
  loadFeatureMap,
  resolveTarget,
  type FeatureMapDocument,
  type ValidationIssue,
} from '@featuremap/schema'
import {
  CHECKS_OPTIONS,
  describeChecks,
  describeEdgeWarnings,
  describeFreshnessWarnings,
  judgeChecks,
  parseChecksOptions,
  reportChecks,
} from '../checks.js'
import { formatCoverage, measureCoverage } from '../coverage.js'
import { describeStaleCodeRefs, findStaleCodeRefs } from '../git/affected.js'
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
    options: {
      coverage: { type: 'boolean', default: false },
      ...CHECKS_OPTIONS,
      json: { type: 'boolean', default: false },
    },
  })
  const target = requirePath(positionals, 'validate')

  try {
    const doc = await loadFeatureMap(target)
    const request = await parseChecksOptions(values, target, { command: 'validate', cwd: io.cwd }, ['repo'])
    const judged = request && (await judgeChecks(request, doc))
    const { root } = await resolveTarget(target)
    const summary = summarize(doc)
    const staleCodeRefs =
      values.repo === undefined
        ? undefined
        : await findStaleCodeRefs(doc, root, values.repo && path.resolve(io.cwd, values.repo), 'validate')
    const coverage = values.coverage ? await measureCoverage(doc, root) : undefined
    const checks = judged && reportChecks(judged, doc)
    if (values.json) {
      io.stdout(`${JSON.stringify({ valid: true, summary, issues: [], staleCodeRefs, coverage, checks }, null, 2)}\n`)
    } else {
      io.stdout(
        `✓ valid: ${summary.name} (current ${summary.currentVersion}) — ${summary.flows} flows, ${summary.cards} cards, ${summary.edges} edges, ${summary.versions} versions\n`,
      )
      if (coverage) io.stdout(formatCoverage(coverage, doc.meta))
      if (checks) io.stdout(describeChecks(checks))
      io.stderr(describeStaleCodeRefs('these codeRefs match no file in the repository:', staleCodeRefs ?? []))
      if (checks) io.stderr(describeEdgeWarnings(checks) + describeFreshnessWarnings(checks))
    }
    return 0
  } catch (error) {
    if (error instanceof FeatureMapValidationError) return reportFailure(error.issues, values.json, io)
    throw error
  }
}
