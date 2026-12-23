# Changelog


## v0.2.0

[compare changes](https://github.com/NamesMT/pmtiles-sources/compare/v0.1.2...v0.2.0)

### 🩹 Fixes

- Match npm provenance casing and allow verified publish-only retries ([53acc27](https://github.com/NamesMT/pmtiles-sources/commit/53acc27))
- Reject empty and truncated storage ranges without Content-Range ([631023d](https://github.com/NamesMT/pmtiles-sources/commit/631023d))
- Make pmtiles a peer dependency and support version 4 ([5cc8395](https://github.com/NamesMT/pmtiles-sources/commit/5cc8395))
- Read tile bytes without aws-lite content parsing ([b6f4e32](https://github.com/NamesMT/pmtiles-sources/commit/b6f4e32))
- Quote the ETag sent in If-Match ([d003e1c](https://github.com/NamesMT/pmtiles-sources/commit/d003e1c))
- Reject a pending read as soon as its signal aborts ([99d59b8](https://github.com/NamesMT/pmtiles-sources/commit/99d59b8))
- Limit how long one storage read may take ([2880521](https://github.com/NamesMT/pmtiles-sources/commit/2880521))
- Stop installing the AWS SDK for types ([b0f57bc](https://github.com/NamesMT/pmtiles-sources/commit/b0f57bc))

### 📖 Documentation

- Explain cache keys for sources on different endpoints ([5555af7](https://github.com/NamesMT/pmtiles-sources/commit/5555af7))
- Explain S3 types and cached header failures ([f6c20fe](https://github.com/NamesMT/pmtiles-sources/commit/f6c20fe))

### 🏡 Chore

- Remove the release script that bypasses the workflow ([4e21b76](https://github.com/NamesMT/pmtiles-sources/commit/4e21b76))

### 🤖 CI

- Allow time for npm indexing and document manual retries ([dcd3121](https://github.com/NamesMT/pmtiles-sources/commit/dcd3121))
- Run release checks on pull requests and main with read-only permissions ([d30a647](https://github.com/NamesMT/pmtiles-sources/commit/d30a647))

### ❤️ Contributors

- Trung Dang ([@NamesMT](https://github.com/NamesMT))

## v0.1.2

[compare changes](https://github.com/namesmt/pmtiles-sources/compare/v0.1.1...v0.1.2)

### 🩹 Fixes

- Isolate S3 byte ranges and correct package imports ([4b86ad3](https://github.com/namesmt/pmtiles-sources/commit/4b86ad3))
- Isolate storage cache keys and discard cancelled range reads ([061334f](https://github.com/namesmt/pmtiles-sources/commit/061334f))
- Validate object storage ranges and preserve aws-lite expiry metadata ([5b6881d](https://github.com/namesmt/pmtiles-sources/commit/5b6881d))
- Rebuild distribution files when packing local tarballs ([0a682bd](https://github.com/namesmt/pmtiles-sources/commit/0a682bd))
- Validate packed entry points across npm 11 and 12 ([3bf36c0](https://github.com/namesmt/pmtiles-sources/commit/3bf36c0))

### ✅ Tests

- Cover additional pmtiles-sources runtime paths ([1db9f39](https://github.com/namesmt/pmtiles-sources/commit/1db9f39))

### 🤖 CI

- Validate release contents and publish from a manual workflow ([8badf00](https://github.com/namesmt/pmtiles-sources/commit/8badf00))

### ❤️ Contributors

- Trung Dang ([@NamesMT](https://github.com/NamesMT))
- Codex

## v0.1.1


### 🏡 Chore

- PoC done ([7876940](https://github.com/namesmt/pmtiles-sources/commit/7876940))

### ❤️ Contributors

- NamesMT ([@NamesMT](http://github.com/NamesMT))

