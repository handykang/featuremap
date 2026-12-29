export interface LabelStep {
  minZoom: number
  scale: number
}

export const LABEL_STEPS: readonly LabelStep[] = [
  { minZoom: 0.86, scale: 1 },
  { minZoom: 0.72, scale: 1.2 },
  { minZoom: 0.6, scale: 1.4 },
  { minZoom: 0.5, scale: 1.65 },
  { minZoom: 0.43, scale: 1.9 },
  { minZoom: 0.39, scale: 2.05 },
  { minZoom: 0.34, scale: 2.4 },
  { minZoom: 0.3, scale: 2.75 },
  { minZoom: 0.25, scale: 3.3 },
  { minZoom: 0, scale: Infinity },
]

export function labelStepAt(zoom: number): number {
  return LABEL_STEPS.findIndex(({ minZoom }) => zoom >= minZoom)
}

export function listFittingSteps(room: number): string {
  return LABEL_STEPS.flatMap(({ scale }, step) => (step === 0 || scale <= room ? [step] : [])).join(' ')
}
