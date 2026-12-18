import type { AwsLiteS3 } from '@aws-lite/s3-types'
import { EtagMismatch } from 'pmtiles'
import { DynamicSource } from './dynamic'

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
      const res = await this.liteS3.GetObject({
        Bucket: this.bucket,
        Key: this.pmtilesPath,
        Range: `bytes=${offset}-${offset + length - 1}`,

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
      const body = await res.Body?.transformToByteArray?.() ?? res.Body
      if (!(body instanceof Uint8Array))
        throw new Error('Failed to read response body')

      // Node buffers may share an allocation with unrelated data.
      const data = body.byteOffset === 0 && body.byteLength === body.buffer.byteLength && body.buffer instanceof ArrayBuffer
        ? body.buffer
        : new Uint8Array(body).buffer

      return {
        data,
        etag: res.ETag,
        expires: res.ExpiresString,
        cacheControl: res.CacheControl,
      }
    })
  }
}
