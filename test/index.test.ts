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
