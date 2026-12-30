export function breathe(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      if (signal.aborted) reject(signal.reason)
      else resolve()
    }
    port2.postMessage(null)
  })
}
