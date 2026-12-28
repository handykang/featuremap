/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
export function seedRandom(): void {
  let state = 1
  Math.random = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

export function areFontsAndImagesReady(): boolean {
  return (
    document.fonts.status === 'loaded' &&
    [...document.images].every((image) => {
      const { top, bottom, left, right } = image.getBoundingClientRect()
      const isOnScreen = bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth
      return image.complete || !isOnScreen
    })
  )
}

export async function decodeInPage(images: Array<string | null>) {
  const toDataUrl = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  const base64Of = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1)
  const decode = async (base64: string) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const drawing = canvas.getContext('2d')!
    drawing.drawImage(bitmap, 0, 0)
    const { data, width } = drawing.getImageData(0, 0, canvas.width, canvas.height)
    return { width, pixels: base64Of(await toDataUrl(new Blob([data]))) }
  }
  return Promise.all(images.map((image) => (image === null ? null : decode(image).catch(() => null))))
}

export function findStyled(selectors: string[]): Element[] {
  const roots: Array<Document | ShadowRoot> = [document]
  const found: Element[] = []
  for (const root of roots) {
    for (const element of root.querySelectorAll('*')) if (element.shadowRoot) roots.push(element.shadowRoot)
    for (const selector of selectors) {
      try {
        found.push(...root.querySelectorAll(selector))
      } catch {
        continue
      }
    }
  }
  return found
}

export function isAnyOnScreen(elements: Element[]): boolean {
  return elements.some((element) => {
    const { top, bottom, left, right, width, height } = element.getBoundingClientRect()
    const isInView = width > 0 && height > 0 && bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth
    return isInView && element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  })
}

export async function convertInPage({ base64, type }: { base64: string; type: 'image/png' | 'image/webp' }): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([bytes]))
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  const dataUrl = canvas.toDataURL(type, 1)
  return dataUrl.slice(dataUrl.indexOf(',') + 1)
}

export function hideWithStyle(selectors: string[]): void {
  const style = document.createElement('style')
  style.textContent = `${selectors.join(', ')} { opacity: 0 !important }`
  const attach = () => document.documentElement.append(style)
  if (document.documentElement) attach()
  else document.addEventListener('readystatechange', attach, { once: true })
}

export function isPasswordField(element: Element): boolean {
  return element instanceof HTMLInputElement && element.type === 'password'
}
