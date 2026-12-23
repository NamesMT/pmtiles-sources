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
  expect(getObject).toHaveBeenCalledWith({ Bucket: 'maps', Key: 'city.pmtiles', Range: 'bytes=7-8', rawResponsePayload: true })
  expect(response.etag).toBe('v1')
  expect([...new Uint8Array(response.data)]).toEqual([1, 2])
})

it('translates a failed conditional read to a PMTiles mismatch', async () => {
  const getObject = vi.fn().mockRejectedValue(Object.assign(new Error('ETag changed'), { name: 'PreconditionFailed' }))
  await expect(storage(getObject).getBytes(0, 1, undefined, 'old')).rejects.toBeInstanceOf(EtagMismatch)
  expect(getObject).toHaveBeenCalledWith(expect.objectContaining({ IfMatch: '"old"' }))
})

// With rawResponsePayload, aws-lite copies an error body onto the error one byte at a time.
function rawError(statusCode: number, body: string) {
  return Object.assign(new Error('@aws-lite/client: S3.GetObject: unknown error'), { statusCode }, new TextEncoder().encode(body))
}

it.each([['v1', '"v1"'], ['"v1"', '"v1"'], ['W/"v1"', 'W/"v1"']])('sends the ETag %s as a valid If-Match header', async (etag, IfMatch) => {
  const getObject = vi.fn().mockResolvedValue({ Body: new Uint8Array(1), ETag: etag })
  expect((await storage(getObject).getBytes(0, 1, undefined, etag)).etag).toBe(etag)
  expect(getObject).toHaveBeenCalledWith(expect.objectContaining({ IfMatch }))
})

it('recognises a failed conditional read from an undecoded response', async () => {
  const getObject = vi.fn().mockRejectedValue(rawError(412, ''))
  await expect(storage(getObject).getBytes(0, 1, undefined, 'old')).rejects.toBeInstanceOf(EtagMismatch)
})

it('restores the storage error from an undecoded response', async () => {
  const body = '<?xml version="1.0"?>\n<Error><Code>NoSuchKey</Code><Message>The key does not exist.</Message><RequestId>R1</RequestId></Error>'
  const error = await storage(vi.fn().mockRejectedValue(rawError(404, body))).getBytes(0, 1).catch(e => e)
  expect(error).toMatchObject({
    name: 'NoSuchKey',
    code: 'NoSuchKey',
    statusCode: 404,
    RequestId: 'R1',
    message: '@aws-lite/client: S3.GetObject: The key does not exist.',
  })
  expect(error).not.toHaveProperty('0')
})

it('keeps the text of an undecoded error that is not S3 XML', async () => {
  const error = await storage(vi.fn().mockRejectedValue(rawError(403, 'blocked by proxy'))).getBytes(0, 1).catch(e => e)
  expect(error.name).toBe('Error')
  expect(error.message).toBe('@aws-lite/client: S3.GetObject: blocked by proxy')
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

it.each(['Wed, 21 Oct 2015 07:28:00 GMT', new Date('2015-10-21T07:28:00Z')])('preserves Expires from storage (%s)', async (Expires) => {
  const source = storage(vi.fn().mockResolvedValue({ Body: new Uint8Array(2), ContentRange: 'bytes 0-1/2', Expires }))
  expect((await source.getBytes(0, 16384)).expires).toBe('Wed, 21 Oct 2015 07:28:00 GMT')
})

it('rejects stale bytes if storage ignores IfMatch', async () => {
  const source = storage(vi.fn().mockResolvedValue({ Body: new Uint8Array(1), ETag: 'v2' }))
  await expect(source.getBytes(0, 1, undefined, 'v1')).rejects.toBeInstanceOf(EtagMismatch)
})

it.each([
  [undefined, 5],
  [undefined, 0],
  [undefined, 1],
  ['bytes 0-1/20', 2],
  ['bytes 7-8/20', 1],
  ['bytes 7-7/20', 1],
  ['bytes 7-8/8', 2],
])('rejects inconsistent ranges (%s, %i bytes)', async (ContentRange, size) => {
  const source = storage(vi.fn().mockResolvedValue({ Body: new Uint8Array(size), ContentRange }))
  await expect(source.getBytes(7, 2)).rejects.toThrow(/range/i)
})

it.each([[-1, 2], [0, 0], [0.5, 1], [Number.MAX_SAFE_INTEGER, 2]])('validates byte range %i, %i before I/O', async (offset, length) => {
  const read = vi.fn().mockResolvedValue({ Body: new Uint8Array(1) })
  await expect(storage(read).getBytes(offset, length)).rejects.toThrow(RangeError)
  expect(read).not.toHaveBeenCalled()
})

it('allows a short initial read without Content-Range for small archives', async () => {
  const source = storage(vi.fn().mockResolvedValue({ Body: new Uint8Array(512) }))
  expect((await source.getBytes(0, 16384)).data.byteLength).toBe(512)
})

it('releases the caller when a signal aborts a stalled read', async () => {
  const controller = new AbortController()
  const reason = new Error('cancelled')
  const removed = vi.spyOn(controller.signal, 'removeEventListener')
  const source = new DynamicSource('map', vi.fn().mockReturnValueOnce(new Promise(() => {})).mockResolvedValue({ data: new ArrayBuffer(1) }))
  const stalled = source.getBytes(0, 1, controller.signal)
  await source.getBytes(0, 1, controller.signal)
  expect(removed).toHaveBeenCalledOnce()
  controller.abort(reason)
  await expect(stalled).rejects.toBe(reason)
})

it('rejects a stalled storage read after the time limit', async () => {
  vi.useFakeTimers()
  try {
    const getObject = vi.fn().mockReturnValue(new Promise(() => {}))
    const stalled = expect(storage(getObject).getBytes(0, 1)).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(60_000)
    await stalled

    const client = { GetObject: getObject } as unknown as AwsLiteS3
    const custom = expect(new ObjectStorageLiteSource(client, 'maps', 'city.pmtiles', { timeoutMs: 5 }).getBytes(0, 1)).rejects.toThrow('5 ms')
    await vi.advanceTimersByTimeAsync(5)
    await custom

    void new ObjectStorageLiteSource(client, 'maps', 'city.pmtiles', { timeoutMs: Infinity }).getBytes(0, 1)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    vi.useRealTimers()
  }
})

it('clears the time limit once a read settles', async () => {
  vi.useFakeTimers()
  try {
    await storage(vi.fn().mockResolvedValue({ Body: new Uint8Array(1) })).getBytes(0, 1)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    vi.useRealTimers()
  }
})

it('uses a custom key when sources on different endpoints share a cache', () => {
  const source = storage(vi.fn())
  source.key = 'eu:maps/city.pmtiles'
  expect(source.getKey()).toBe('eu:maps/city.pmtiles')
})
