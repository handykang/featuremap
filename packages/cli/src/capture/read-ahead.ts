export async function* readAhead<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): AsyncGenerator<[T, R]> {
  const inProgress: Array<Promise<R>> = []
  const start = (item: T) => {
    const result = work(item)
    result.catch(() => undefined)
    inProgress.push(result)
  }
  items.slice(0, limit).forEach(start)
  for (const [index, item] of items.entries()) {
    const result = await inProgress.shift()!
    if (index + limit < items.length) start(items[index + limit]!)
    yield [item, result]
  }
}
