// Some browser operations (Blob.arrayBuffer and import) cannot themselves be stopped.
// Detach the awaiting job immediately so it doesn't retain the full package until they settle.
export async function cancellable<T>(
  signal: AbortSignal | undefined,
  operation: Promise<T>,
  stop?: () => void
): Promise<T> {
  if (!signal) return operation
  let cancel: () => void
  const result = new Promise<T>((resolve, reject) => {
    cancel = () => {
      reject(new DOMException('Cancelled', 'AbortError'))
      stop?.()
    }
    operation.then(resolve, reject)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await result
  } finally {
    signal.removeEventListener('abort', cancel!)
  }
}
