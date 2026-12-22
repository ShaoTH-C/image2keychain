import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keys } from '../src/text.js'

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const code = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/plan.js', import.meta.url), 'utf8')

test('both languages have the same texts', () => {
  assert.deepEqual(keys.zh, keys.en)
})

test('every text on the page exists, and every text is used', () => {
  const used = [...page.matchAll(/data-(?:t|label)="(\w+)"/g)].map(m => m[1])
  for (const key of used) assert.ok(keys.en.includes(key), key)
  for (const key of keys.en) assert.ok(used.includes(key) || code.includes(`'${key}'`), `${key} is not used`)
})
