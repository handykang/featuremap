import type { ViewerTextKey } from '../model/viewer-text'

export type Delivery = 'copied' | 'saved' | 'failed'

export const DELIVERY_TEXT = {
  copied: 'copied',
  saved: 'savedToDownloads',
  failed: 'exportFailed',
} as const satisfies Record<Delivery, ViewerTextKey>

const REVOKE_DELAY_MS = 60_000

export function saveFile(content: Blob, fileName: string): void {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}

async function saveInstead(content: Promise<Blob>, fileName: string): Promise<Delivery> {
  try {
    saveFile(await content, fileName)
    return 'saved'
  } catch {
    return 'failed'
  }
}

export function canCopyPng(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'
}

export async function copyPngOrSave(png: Promise<Blob>, fileName: string): Promise<Delivery> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    return 'copied'
  } catch {
    return saveInstead(png, fileName)
  }
}

export async function copyTextOrSave(text: string, fileName: string, type = 'text/markdown'): Promise<Delivery> {
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return saveInstead(Promise.resolve(new Blob([text], { type })), fileName)
  }
}

export async function savePng(png: Promise<Blob>, fileName: string): Promise<Delivery> {
  return saveInstead(png, fileName)
}

export async function isImageOpenToEveryone(url: string): Promise<boolean> {
  try {
    const { ok, status, headers } = await fetch(url, { method: 'HEAD', credentials: 'omit' })
    if (!ok) return status === 405 || status === 501
    return !(headers.get('content-type') ?? 'image/').startsWith('text/html')
  } catch {
    return true
  }
}
