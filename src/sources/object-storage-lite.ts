import type { RangeResponse } from 'pmtiles'
import { EtagMismatch } from 'pmtiles'
import { DynamicSource } from './dynamic'

/** The part of an aws-lite S3 client that this source uses. Clients typed as `AwsLiteS3` satisfy it. */
export interface S3GetObject {
  GetObject: (input: {
    Bucket: string
    Key: string
    Range: string
    IfMatch?: string
    rawResponsePayload?: boolean
  }) => Promise<{
    Body?: unknown
    ETag?: string
    ContentRange?: string
    CacheControl?: string
    Expires?: string | Date
    ExpiresString?: string
  }>
}

function checkRange(range: string | undefined, offset: number, length: number, size: number) {
  if (size > length)
    throw new Error('Storage returned more than the requested byte range')
  if (range === undefined) {
    // Only the initial archive probe may read past EOF without evidence of the total size.
    if (size === 0 || (offset !== 0 && size < length))
      throw new Error('Storage returned an incomplete byte range')
    return
  }

  const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(range)
  const total = match?.[3] === '*' ? Infinity : Number(match?.[3])
  // The initial 16 KiB read can legitimately run past the end of a small archive.
  if (!match || Number(match[1]) !== offset || size === 0
    || Number(match[2]) !== offset + (size - 1) || size !== Math.min(length, total - offset)) {
    throw new Error(`Inconsistent Content-Range: ${range}`)
  }
}

function expiry(value: string | Date | undefined) {
  // aws-lite returns the raw header. SDK clients may supply a Date instead.
  return value instanceof Date ? value.toUTCString() : value
}

function quoteEtag(etag: string) {
  // aws-lite strips the quotes from response ETags, but If-Match requires them.
  return /^(?:W\/)?"/.test(etag) ? etag : `"${etag}"`
}

/**
 * With `rawResponsePayload`, aws-lite also leaves error bodies undecoded and copies them onto the error,
 * one property per byte. Put back the code and message it reports for decoded S3 errors.
 */
function restoreError(error: Error & Record<string, unknown>) {
  const bytes: number[] = []
  for (let i = 0; typeof error[i] === 'number'; i++) {
    bytes.push(error[i] as number)
    delete error[i]
  }
  if (!bytes.length)
    return

  const body = new TextDecoder().decode(new Uint8Array(bytes))
  let message = body
  if (body.includes('<Error>')) {
    for (const [, name, value] of body.matchAll(/<(\w+)>([^<]*)<\/\1>/g)) {
      if (name === 'Message')
        message = value
      else if (name === 'Code')
        error.name = error.code = value
      else
        error[name] = value
    }
  }
  error.message = error.message.replace(/unknown error$/, () => message)
}

/** aws-lite has no request timeout and never settles when a connection stalls or is cut mid-body. */
async function withTimeLimit<T>(read: Promise<T>, ms: number): Promise<T> {
  // setTimeout fires at once for delays above 2^31-1, including Infinity.
  if (ms > 2 ** 31 - 1)
    return read

  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`Storage read took longer than ${ms} ms`), { name: 'TimeoutError' })), ms)
  })
  try {
    return await Promise.race([read, limit])
  }
  finally {
    clearTimeout(timer)
  }
}

export interface ObjectStorageLiteOptions {
  /** Longest time for one range read, including aws-lite retries. `Infinity` disables it. Default: 60000. */
  timeoutMs?: number
}

/** Read PMTiles ranges from S3-compatible storage using aws-lite. */
export class ObjectStorageLiteSource extends DynamicSource {
  constructor(
    private liteS3: S3GetObject,
    private bucket: string,
    private pmtilesPath: string,
    private options: ObjectStorageLiteOptions = {},
  ) {
    super(JSON.stringify([bucket, pmtilesPath]), async ({
      offset,
      length,
      signal,
      etag,
    }) => {
      const end = offset + (length - 1)
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || !Number.isSafeInteger(end))
        throw new RangeError('Invalid PMTiles byte range')

      const res = await this.liteS3.GetObject({
        Bucket: this.bucket,
        Key: this.pmtilesPath,
        Range: `bytes=${offset}-${end}`,

        // Otherwise aws-lite parses the bytes as text, JSON or XML when the object's Content-Type says so.
        rawResponsePayload: true,
        // aws-lite rejects an explicit undefined IfMatch.
        ...(etag ? { IfMatch: quoteEtag(etag) } : {}),
      })
        .catch((e) => {
          if (e instanceof Error) {
            restoreError(e as Error & Record<string, unknown>)
            if (e.name === 'PreconditionFailed' || (e as { statusCode?: number }).statusCode === 412)
              throw new EtagMismatch()
          }
          throw e
        })

      signal?.throwIfAborted()
      if (etag && res.ETag && etag !== res.ETag)
        throw new EtagMismatch()

      const body = await (res.Body as { transformToByteArray?: () => Promise<Uint8Array> } | undefined)?.transformToByteArray?.() ?? res.Body
      if (!(body instanceof Uint8Array))
        throw new Error('Failed to read response body')

      checkRange(res.ContentRange, offset, length, body.byteLength)

      // Node buffers may share an allocation with unrelated data.
      const data = body.byteOffset === 0 && body.byteLength === body.buffer.byteLength && body.buffer instanceof ArrayBuffer
        ? body.buffer
        : new Uint8Array(body).buffer

      return {
        data,
        etag: res.ETag,
        expires: res.ExpiresString ?? expiry(res.Expires),
        cacheControl: res.CacheControl,
      }
    })
  }

  override getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
    return withTimeLimit(super.getBytes(offset, length, signal, etag), this.options.timeoutMs ?? 60_000)
  }
}
