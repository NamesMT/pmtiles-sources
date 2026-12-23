# pmtiles-sources ![TypeScript heart icon](https://img.shields.io/badge/♡-%23007ACC.svg?logo=typescript&logoColor=white)

[![npm version][npm-version-src]][npm-version-href]
[![npm downloads][npm-downloads-src]][npm-downloads-href]
[![Codecov][codecov-src]][codecov-href]
[![Bundlejs][bundlejs-src]][bundlejs-href]
[![jsDocs.io][jsDocs-src]][jsDocs-href]

Read [PMTiles](https://github.com/protomaps/PMTiles) archives from S3-compatible storage or a custom byte-range reader.

## Usage

```sh
pnpm add @namesmt/pmtiles-sources pmtiles
```

`pmtiles` 3 and 4 are supported. It is a peer dependency because PMTiles only reloads a replaced archive when both packages share one copy.

```ts
import { DynamicSource } from '@namesmt/pmtiles-sources/sources/dynamic'
import { ObjectStorageLiteSource } from '@namesmt/pmtiles-sources/sources/object-storage-lite'
```

For TypeScript, also run `pnpm add -D @aws-lite/s3-types` and add `import type {} from '@aws-lite/s3-types'`, which types `aws.S3`.

Pass an aws-lite S3 client, bucket and object key to `new ObjectStorageLiteSource(s3, 'maps', 'city.pmtiles')`.
The cache key identifies the bucket and object name separately, but not the endpoint or account. If sources from different endpoints share one PMTiles cache, give each its own key: `source.key = 'eu:maps/city.pmtiles'`.

An aborted signal prevents new reads and rejects pending ones at once. The aws-lite request itself cannot be interrupted, so it finishes in the background and its result is discarded.

Each storage read is limited to 60 seconds, because aws-lite has no timeout of its own. Change it with a fourth argument, `{ timeoutMs: 10_000 }`.

PMTiles caches a failed header read. After one, create a new `PMTiles` instance.

Offsets must be nonnegative safe integers and lengths must be positive. The adapter checks returned range headers against the bytes received, accepts short reads at the end of an archive and raises PMTiles `EtagMismatch` if storage returns a different object version. Cache metadata includes the storage expiry header.

For other backends, use `new DynamicSource(key, readRange)`. The callback receives `{ offset, length, signal, etag }` and returns a promise resolving to a PMTiles `RangeResponse`.

For local development, run `pnpm dev` to rebuild both package entries on changes.

## Releasing

Maintainers can run [Release](https://github.com/NamesMT/pmtiles-sources/actions/workflows/release.yml) on `main` with a higher version such as `1.2.3` or `1.2.3-rc.1`. Select **dry-run** to test the build, version bump and release notes without pushing or publishing.

Before the first live run, configure npm trusted publishing for this repository and `release.yml`. The workflow pushes the release commit and tag together, creates the GitHub release and publishes to npm. Prereleases use the `next` tag.

For an interrupted upload, check the exact version on npm and any pending approvals. Once you confirm publication failed, run **Release** on `main` with the existing version and **publish-only**. Combine it with **dry-run** to validate without uploading. Only the workflow and npm repository URL may differ from the tag.

## License [![License][license-src]][license-href]
[MIT](./LICENSE) License © 2024 [NamesMT](https://github.com/NamesMT)

<!-- Badges -->

[npm-version-src]: https://img.shields.io/npm/v/@namesmt/pmtiles-sources?labelColor=18181B&color=F0DB4F
[npm-version-href]: https://npmjs.com/package/@namesmt/pmtiles-sources
[npm-downloads-src]: https://img.shields.io/npm/dm/@namesmt/pmtiles-sources?labelColor=18181B&color=F0DB4F
[npm-downloads-href]: https://npmjs.com/package/@namesmt/pmtiles-sources
[codecov-src]: https://img.shields.io/codecov/c/gh/namesmt/pmtiles-sources/main?labelColor=18181B&color=F0DB4F
[codecov-href]: https://codecov.io/gh/namesmt/pmtiles-sources
[license-src]: https://img.shields.io/github/license/namesmt/pmtiles-sources.svg?labelColor=18181B&color=F0DB4F
[license-href]: https://github.com/namesmt/pmtiles-sources/blob/main/LICENSE
[bundlejs-src]: https://img.shields.io/bundlejs/size/@namesmt/pmtiles-sources?labelColor=18181B&color=F0DB4F
[bundlejs-href]: https://bundlejs.com/?q=@namesmt/pmtiles-sources
[jsDocs-src]: https://img.shields.io/badge/Check_out-jsDocs.io---?labelColor=18181B&color=F0DB4F
[jsDocs-href]: https://www.jsdocs.io/package/@namesmt/pmtiles-sources
