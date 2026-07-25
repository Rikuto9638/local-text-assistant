import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'

import { resolveFoundryModelCacheDirectory } from '../src/main/foundry/model-cache-directory.ts'

test('uses the Foundry CLI cache directory from its configuration', () => {
  const configuredDirectory = path.resolve('custom-foundry-cache')

  assert.equal(
    resolveFoundryModelCacheDirectory('C:\\Users\\example', {
      serviceSettings: { cacheDirectoryPath: configuredDirectory },
    }),
    path.normalize(configuredDirectory),
  )
})

test('uses the Foundry CLI default when no cache directory is configured', () => {
  const homeDirectory = path.resolve('foundry-home')

  assert.equal(
    resolveFoundryModelCacheDirectory(homeDirectory, null),
    path.join(homeDirectory, '.foundry', 'cache', 'models'),
  )
})
