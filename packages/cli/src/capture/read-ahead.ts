export async function* readAhead<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): AsyncGenerator<[T, R]> {
  const started: Array<Promise<R>> = []
  const start = () => {
    const item = items[started.length]
    if (item === undefined) return
    const result = work(item)
    result.catch(() => undefined)
    started.push(result)
  }
  for (let count = 0; count < limit; count += 1) start()
  for (const [index, item] of items.entries()) {
    const result = await started[index]!
    start()
    yield [item, result]
  }
}
