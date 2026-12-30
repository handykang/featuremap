import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  FeatureMapValidationError,
  formatIssue,
  loadMapSource,
  resolveTarget,
  toFeatureMap,
  type FeatureMapDocument,
  type ValidationIssue,
} from '@featuremap/schema'
import { CAPTURE_CONFIG_FILE, loadCaptureConfig, type CoverageSettings } from '../capture/config.js'
import { firstLine } from '../capture/launch.js'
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
import { findScreenFiles, formatScreenFiles, type ScreenFiles } from '../git/screen-files.js'
import { requirePath, type CliIo } from '../io.js'
import { describeTranslationSummary, describeTranslationWarnings, measureTranslations } from '../translations.js'

function summarize(doc: FeatureMapDocument) {
  const uses = doc.flows.reduce((total, flow) => total + (flow.uses?.length ?? 0), 0)
  return {
    name: doc.meta.name,
    currentVersion: doc.meta.currentVersion,
    flows: doc.flows.length,
    cards: doc.flows.reduce((total, flow) => total + flow.cards.length, 0),
    edges: doc.flows.reduce((total, flow) => total + flow.edges.length, 0),
    ...(uses > 0 ? { uses } : {}),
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

async function loadCoverageSettings(root: string, explicitConfig: string | undefined, io: CliIo): Promise<CoverageSettings | undefined> {
  try {
    return (await loadCaptureConfig(root, explicitConfig, 'validate')).coverage
  } catch (error) {
    if (explicitConfig !== undefined) throw error
    io.stderr(`! did not look for screens without a card, because ${CAPTURE_CONFIG_FILE} could not be read: ${firstLine(error)}\n`)
    return undefined
  }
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
    const source = await loadMapSource(target)
    const doc = toFeatureMap(source)
    const request = await parseChecksOptions(values, target, { command: 'validate', cwd: io.cwd }, [
      'repo',
      ...(values.coverage ? (['config'] as const) : []),
    ])
    const judged = request && (await judgeChecks(request, doc))
    const { root } = await resolveTarget(target)
    const summary = summarize(doc)
    const repo = values.repo && path.resolve(io.cwd, values.repo)
    const staleCodeRefs = repo === undefined ? undefined : await findStaleCodeRefs(doc, root, repo, 'validate')
    const settings = values.coverage ? await loadCoverageSettings(root, values.config && path.resolve(io.cwd, values.config), io) : undefined
    const screenFiles: ScreenFiles | undefined = settings && (await findScreenFiles(doc, root, settings, repo, 'validate'))
    const measured = values.coverage ? await measureCoverage(doc, root) : undefined
    const coverage = measured && { ...measured, ...(screenFiles ? { screenFiles } : {}) }
    const checks = judged && reportChecks(judged, doc)
    const translations = measureTranslations(source.document, source.localeFiles)
    if (values.json) {
      io.stdout(`${JSON.stringify({ valid: true, summary, issues: [], staleCodeRefs, coverage, checks, translations }, null, 2)}\n`)
    } else {
      io.stdout(
        `✓ valid: ${summary.name} (current ${summary.currentVersion}) — ${summary.flows} flows, ${summary.cards} cards, ${summary.edges} edges, ${summary.uses ? `${summary.uses} reused flow${summary.uses === 1 ? '' : 's'}, ` : ''}${summary.versions} versions\n`,
      )
      if (translations) io.stdout(describeTranslationSummary(translations))
      if (coverage) io.stdout(formatCoverage(coverage, doc.meta))
      if (screenFiles) io.stdout(formatScreenFiles(screenFiles))
      if (checks) io.stdout(describeChecks(checks))
      io.stderr(describeStaleCodeRefs('these codeRefs match no file in the repository:', staleCodeRefs ?? []))
      if (translations) io.stderr(describeTranslationWarnings(translations))
      if (checks) io.stderr(describeEdgeWarnings(checks) + describeFreshnessWarnings(checks))
    }
    return 0
  } catch (error) {
    if (error instanceof FeatureMapValidationError) return reportFailure(error.issues, values.json, io)
    throw error
  }
}
