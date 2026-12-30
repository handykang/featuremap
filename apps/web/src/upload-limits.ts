import type { Language } from '@featuremap/schema/browser'

export const UPLOAD_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  maxFileCount: 50,
  maxTotalBytes: 15 * 1024 * 1024,
} as const

export interface UploadLimits {
  maxFileBytes: number
  maxFileCount: number
  maxTotalBytes: number
}

export interface UploadCandidate {
  name: string
  size: number
}

export type UploadLimitResult = { ok: true } | { ok: false; message: string }

function formatMegabytes(bytes: number): string {
  return `${Number((bytes / (1024 * 1024)).toFixed(1))}MB`
}

const TOO_MANY: Record<Language, (count: number, max: number) => string> = {
  ko: (count, max) => `파일이 너무 많습니다: ${count}개 (최대 ${max}개).`,
  en: (count, max) => `Too many files: ${count} (max ${max}).`,
  ja: (count, max) => `ファイルが多すぎます: ${count}件（最大 ${max}件）。`,
}
const FILE_TOO_LARGE: Record<Language, (name: string, size: string, max: string) => string> = {
  ko: (name, size, max) => `파일이 너무 큽니다: ${name} (${size}, 파일당 최대 ${max}).`,
  en: (name, size, max) => `File too large: ${name} (${size}, max ${max} per file).`,
  ja: (name, size, max) => `ファイルが大きすぎます: ${name}（${size}、1件あたり最大 ${max}）。`,
}
const TOTAL_TOO_LARGE: Record<Language, (size: string, max: string) => string> = {
  ko: (size, max) => `전체 크기가 너무 큽니다: ${size} (최대 ${max}).`,
  en: (size, max) => `Total size too large: ${size} (max ${max}).`,
  ja: (size, max) => `合計サイズが大きすぎます: ${size}（最大 ${max}）。`,
}

export function checkUploadLimits(
  files: readonly UploadCandidate[],
  language: Language,
  limits: UploadLimits = UPLOAD_LIMITS,
): UploadLimitResult {
  if (files.length > limits.maxFileCount) {
    return { ok: false, message: TOO_MANY[language](files.length, limits.maxFileCount) }
  }
  const oversized = files.find((file) => file.size > limits.maxFileBytes)
  if (oversized) {
    return { ok: false, message: FILE_TOO_LARGE[language](oversized.name, formatMegabytes(oversized.size), formatMegabytes(limits.maxFileBytes)) }
  }
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > limits.maxTotalBytes) {
    return { ok: false, message: TOTAL_TOO_LARGE[language](formatMegabytes(total), formatMegabytes(limits.maxTotalBytes)) }
  }
  return { ok: true }
}
