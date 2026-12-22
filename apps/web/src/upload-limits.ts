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

export function checkUploadLimits(
  files: readonly UploadCandidate[],
  limits: UploadLimits = UPLOAD_LIMITS,
): UploadLimitResult {
  if (files.length > limits.maxFileCount) {
    return {
      ok: false,
      message: `파일이 너무 많습니다: ${files.length}개 (최대 ${limits.maxFileCount}개).\nToo many files: ${files.length} (max ${limits.maxFileCount}).`,
    }
  }
  const oversized = files.find((file) => file.size > limits.maxFileBytes)
  if (oversized) {
    const max = formatMegabytes(limits.maxFileBytes)
    return {
      ok: false,
      message: `파일이 너무 큽니다: ${oversized.name} (${formatMegabytes(oversized.size)}, 파일당 최대 ${max}).\nFile too large: ${oversized.name} (${formatMegabytes(oversized.size)}, max ${max} per file).`,
    }
  }
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > limits.maxTotalBytes) {
    const max = formatMegabytes(limits.maxTotalBytes)
    return {
      ok: false,
      message: `전체 크기가 너무 큽니다: ${formatMegabytes(total)} (최대 ${max}).\nTotal size too large: ${formatMegabytes(total)} (max ${max}).`,
    }
  }
  return { ok: true }
}
