import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    'sources/dynamic': 'src/sources/dynamic.ts',
    'sources/object-storage-lite': 'src/sources/object-storage-lite.ts',
  },
  dts: true,
  target: 'node20',
})
