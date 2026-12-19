import type { AwsLiteS3 } from '@aws-lite/s3-types'
import { EtagMismatch } from 'pmtiles'
import { DynamicSource } from './dynamic'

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

/** Read PMTiles ranges from S3-compatible storage using aws-lite. */
export class ObjectStorageLiteSource extends DynamicSource {
  constructor(
    private liteS3: AwsLiteS3,
    private bucket: string,
    private pmtilesPath: string,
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

        // aws-lite rejects an explicit undefined IfMatch.
        ...(etag ? { IfMatch: etag } : {}),
      })
        .catch((e) => {
          if (e instanceof Error && e.name === 'PreconditionFailed') {
            throw new EtagMismatch()
          }
          throw e
        })

      signal?.throwIfAborted()
      if (etag && res.ETag && etag !== res.ETag)
        throw new EtagMismatch()

      const body = await res.Body?.transformToByteArray?.() ?? res.Body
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
}
