import type { AwsLiteS3 } from '@aws-lite/s3-types'
import { EtagMismatch } from 'pmtiles'
import { expect, it, vi } from 'vitest'
import { DynamicSource } from '~/sources/dynamic'
import { ObjectStorageLiteSource } from '~/sources/object-storage-lite'

it('forwards the range, cancellation signal and ETag', async () => {
  const read = vi.fn().mockResolvedValue({ data: new ArrayBuffer(3) })
  const source = new DynamicSource('map', read)
  const { signal } = new AbortController()
  expect(source.getKey()).toBe('map')
  await source.getBytes(4, 3, signal, 'v1')
  expect(read).toHaveBeenCalledWith({ offset: 4, length: 3, signal, etag: 'v1' })
})

function storage(getObject: ReturnType<typeof vi.fn>) {
  return new ObjectStorageLiteSource({ GetObject: getObject } as unknown as AwsLiteS3, 'maps', 'city.pmtiles')
}

it('returns only the requested bytes from a pooled buffer', async () => {
  const body = new Uint8Array([99, 1, 2, 99]).subarray(1, 3)
  const getObject = vi.fn().mockResolvedValue({ Body: body, ETag: 'v1' })
  const response = await storage(getObject).getBytes(7, 2)
  expect(getObject).toHaveBeenCalledWith({ Bucket: 'maps', Key: 'city.pmtiles', Range: 'bytes=7-8' })
  expect(response.etag).toBe('v1')
  expect([...new Uint8Array(response.data)]).toEqual([1, 2])
})

it('translates a failed conditional read to a PMTiles mismatch', async () => {
  const getObject = vi.fn().mockRejectedValue(Object.assign(new Error('ETag changed'), { name: 'PreconditionFailed' }))
  await expect(storage(getObject).getBytes(0, 1, undefined, 'old')).rejects.toBeInstanceOf(EtagMismatch)
  expect(getObject).toHaveBeenCalledWith(expect.objectContaining({ IfMatch: 'old' }))
})

it('preserves the range and cache metadata from an SDK stream', async () => {
  const bytes = new Uint8Array([1, 2, 3])
  const getObject = vi.fn().mockResolvedValue({
    Body: { transformToByteArray: async () => bytes },
    CacheControl: 'max-age=60',
    ExpiresString: 'Wed, 21 Oct 2015 07:28:00 GMT',
  })
  const response = await storage(getObject).getBytes(0, 3)
  expect(response.data).toBe(bytes.buffer)
  expect(response.cacheControl).toBe('max-age=60')
  expect(response.expires).toBe('Wed, 21 Oct 2015 07:28:00 GMT')
})

it('rejects missing bodies and propagates unrelated storage failures', async () => {
  const error = new Error('storage unavailable')
  const source = storage(vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(error))
  await expect(source.getBytes(0, 1)).rejects.toThrow('Failed to read response body')
  await expect(source.getBytes(0, 1)).rejects.toBe(error)
})

it('separates bucket and object names in cache keys', () => {
  const client = {} as AwsLiteS3
  const a = new ObjectStorageLiteSource(client, 'maps', 'city.pmtiles')
  const b = new ObjectStorageLiteSource(client, 'map', 'scity.pmtiles')
  expect(a.getKey()).not.toBe(b.getKey())
})

it('does not start cancelled reads', async () => {
  const read = vi.fn()
  const reason = new Error('cancelled')
  await expect(storage(read).getBytes(0, 1, AbortSignal.abort(reason))).rejects.toBe(reason)
  expect(read).not.toHaveBeenCalled()
})

it('skips body conversion when a request is cancelled during the read', async () => {
  const controller = new AbortController()
  const convert = vi.fn()
  const read = vi.fn().mockResolvedValue({ Body: { transformToByteArray: convert } })
  const result = storage(read).getBytes(0, 1, controller.signal)
  const reason = new Error('cancelled')
  controller.abort(reason)
  await expect(result).rejects.toBe(reason)
  expect(convert).not.toHaveBeenCalled()
})
