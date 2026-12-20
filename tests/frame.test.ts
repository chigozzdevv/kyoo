import { expect, it } from 'vitest'
import { visibleFrame } from '../src/ui/frame'

it('fits the exposed frame on narrow and horizontally scrolled hosts', () => {
  expect(visibleFrame(636, 0, 340)).toEqual({ offset: 0, space: 340 })
  expect(visibleFrame(636, 232.5, 369)).toEqual({ offset: 232, space: 369 })
  expect(visibleFrame(636, 285, 369)).toEqual({ offset: 285, space: 351 })
})
it('ignores transient clipping, hidden frames and desktop rounding', () => {
  expect(visibleFrame(896, 0, 896)).toBeUndefined()
  expect(visibleFrame(896, 0, 895.25)).toBeUndefined()
  expect(visibleFrame(636, 0, 0)).toBeUndefined()
  expect(visibleFrame(636, 0, NaN)).toBeUndefined()
})
