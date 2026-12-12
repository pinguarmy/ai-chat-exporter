import { expect, it } from 'vitest'
import { updateRecentInventory } from '../../src/core/recent-chatgpt'

it('retains the oldest outstanding activity on overflow and removes only completed versions', () => {
  const previous = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [String(i), 1001 - i]))
  const next = updateRecentInventory(
    previous,
    undefined,
    3000,
    [{ id: 'new', updatedAt: 2000 }],
    id => (id === '0' ? 1001 : 0)
  )
  expect(next.windowGap).toBe(true)
  expect(Object.keys(next.pending)).toHaveLength(1000)
  expect(next.pending['1000']).toBe(1)
  expect(next.pending['0']).toBeUndefined()
  expect(previous['0']).toBe(1001)
})

it('keeps the newest outstanding version until a finite receipt covers it', () => {
  const prior = { a: 21, b: 3, c: 7 }
  const receipts = { a: 20, b: Infinity, c: 7 }
  const result = updateRecentInventory(
    prior,
    undefined,
    45,
    [
      { id: 'a', updatedAt: 19 },
      { id: 'b', updatedAt: 5 }
    ],
    id => receipts[id as keyof typeof receipts]
  )
  expect(result.pending).toEqual({ a: 21, b: 5 })
  expect(prior).toEqual({ a: 21, b: 3, c: 7 })
})
