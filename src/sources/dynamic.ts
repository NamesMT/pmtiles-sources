import type { RangeResponse, Source } from 'pmtiles'

export class DynamicSource implements Source {
  constructor(
    public key: string,
    private bytesGetter: (
      { offset, length, signal, etag }: { offset: number, length: number, signal?: AbortSignal, etag?: string },
    ) => Promise<RangeResponse>,
  ) {
  }

  getKey() {
    return this.key
  }

  async getBytes(
    offset: number,
    length: number,
    signal?: AbortSignal,
    etag?: string,
  ): Promise<RangeResponse> {
    signal?.throwIfAborted()
    const read = this.bytesGetter({ offset, length, signal, etag })
    if (!signal)
      return read

    // Readers may ignore the signal, so a stalled read must not hold the caller.
    let onAbort!: () => void
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason)
      signal.addEventListener('abort', onAbort, { once: true })
    })
    try {
      const response = await Promise.race([read, aborted])
      signal.throwIfAborted()
      return response
    }
    finally {
      signal.removeEventListener('abort', onAbort)
    }
  }
}
