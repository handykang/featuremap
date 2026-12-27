const files = import.meta.glob<string>('./media/*', { eager: true, query: '?url', import: 'default' })

export function mediaUrl(name: string): string {
  const url = files[`./media/${name}`]
  if (!url) throw new Error(`Missing home page media: ${name}`)
  return url
}
