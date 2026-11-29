// Тесты распознавания сжатия и строки истории «было → стало».
import { expect, test } from 'claude-code/testing'
import { compactEntry, isMainCompaction } from './compact'

test('only the compact_boundary notice of the main session counts as a compaction', () => {
  expect(isMainCompaction({ message: { type: 'system', name: 'compact_boundary' } })).toBe(true)
  expect(isMainCompaction({ agentId: 'a1', message: { type: 'system', name: 'compact_boundary' } })).toBe(false)
  expect(isMainCompaction({ message: { type: 'system', name: 'local_command' } })).toBe(false)
  expect(isMainCompaction({ message: { type: 'user' } })).toBe(false)
})

test('a compaction line is written only when /context dropped', () => {
  expect(compactEntry(130000, 70000)).toEqual({ text: '', before: 130000, after: 70000, compact: true })
  expect(compactEntry(74000, 74000)).toBe(null)
  expect(compactEntry(undefined, 70000)).toBe(null)
  expect(compactEntry(130000, undefined)).toBe(null)
})
