export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export const percentile = (values, share) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))]

const round = (value) => (Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 100) / 100)

export function summarize(runs) {
  const names = [...new Set(runs.flatMap((run) => Object.keys(run)))]
  return Object.fromEntries(
    names.map((name) => {
      const values = runs.flatMap((run) => run[name] ?? [])
      return [name, { median: round(median(values)), min: round(Math.min(...values)), max: round(Math.max(...values)), runs: values.length }]
    }),
  )
}

export function printComparison(title, results) {
  const labels = Object.keys(results)
  const names = [...new Set(labels.flatMap((label) => Object.keys(results[label])))]
  const cell = (found) => (found ? `${found.median} (${found.min}–${found.max})` : '-')
  const change = (name) => {
    const [before, after] = labels.map((label) => results[label][name]?.median)
    return labels.length === 2 && before && after !== undefined ? ` | ${(((after - before) / before) * 100).toFixed(1)}%` : ''
  }
  console.log(`\n### ${title}\n\n| metric | ${labels.join(' | ')}${labels.length === 2 ? ' | change' : ''} |\n|---|${'---|'.repeat(labels.length + (labels.length === 2 ? 1 : 0))}`)
  for (const name of names) console.log(`| ${name} | ${labels.map((label) => cell(results[label][name])).join(' | ')}${change(name)} |`)
}
