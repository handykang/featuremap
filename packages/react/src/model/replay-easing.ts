export type Easing = (progress: number) => number

export const easeInOut: Easing = (progress) =>
  progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2

export const jumpHalfway: Easing = (progress) => (progress < 0.5 ? 0 : 1)
