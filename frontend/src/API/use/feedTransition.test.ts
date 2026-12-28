import { FeedCards } from './feedCards'
import { closingGapAt, planTracks, shadowAt, stackOrder, Track, trackAt } from './feedTransition'

const view = { width: 1280, height: 800 }
const GAP = 64

const feed = (cards: [id: number, top: number][], left = 240, right = 1024): FeedCards => ({
  order: cards.map(([id]) => id),
  boxes: new Map(cards.map(([id, top]) => [id, { left, right, top, bottom: top + 200, height: 200 }])),
})
const plan = (before: FeedCards, after: FeedCards) => planTracks(before, after, view, GAP)

describe('planTracks', () => {
  test('moves a visible card between its places', () => {
    expect(plan(feed([[1, 100]]), feed([[1, 500]])).get(1)).toMatchObject({ from: 100, to: 500, phase: 'stay' })
  })

  test('sends a leaving card just past the edge', () => {
    const up = plan(feed([[1, 100]]), feed([[1, -9000]])).get(1)
    const down = plan(feed([[1, 100]]), feed([[1, 9000]])).get(1)
    expect(up).toMatchObject({ from: 100, to: -284, phase: 'leave' })
    expect(down).toMatchObject({ from: 100, to: 852, phase: 'leave' })
  })

  test('brings an arriving card from just past the edge', () => {
    const fromAbove = plan(feed([[1, -9000]]), feed([[1, 100]])).get(1)
    const fromBelow = plan(feed([[1, 9000]]), feed([[1, 100]])).get(1)
    expect(fromAbove).toMatchObject({ from: -284, to: 100, phase: 'arrive' })
    expect(fromBelow).toMatchObject({ from: 852, to: 100, phase: 'arrive' })
  })

  test("doesn't move cards that are off screen before and after", () => {
    const track = plan(feed([[1, -900]]), feed([[1, 900]])).get(1)
    expect(track).toMatchObject({ from: 900, to: 900, shift: 0 })
  })

  test("doesn't move new cards", () => {
    expect(plan(feed([]), feed([[1, 300]])).get(1)).toMatchObject({ from: 300, to: 300, shift: 0 })
  })

  test('lifts cards when some go up and others down', () => {
    const before = feed([
      [1, 100],
      [2, 300],
      [3, 500],
    ])
    const after = feed([
      [3, 100],
      [2, 300],
      [1, 500],
    ])
    const tracks = plan(before, after)
    expect([1, 2, 3].map((id) => tracks.get(id)?.shift)).toEqual([24, 0, -24])
  })

  test("doesn't lift cards that all go the same way", () => {
    const before = feed([
      [1, 100],
      [2, 300],
    ])
    const after = feed([
      [1, 200],
      [2, 400],
    ])
    expect(Array.from(plan(before, after).values(), ({ shift }) => shift)).toEqual([0, 0])
  })

  test('limits the shift to the margin beside the text', () => {
    const before: [number, number][] = [
      [1, 100],
      [2, 400],
    ]
    const after: [number, number][] = [
      [2, 100],
      [1, 400],
    ]
    const shifts = (left: number, right: number) =>
      Array.from(plan(feed(before, left, right), feed(after, left, right)).values(), ({ shift }) => shift)
    expect(shifts(16, 1000)).toEqual([-16, 16])
    expect(shifts(100, 1270)).toEqual([-10, 10])
  })
})

describe('trackAt', () => {
  const track = (phase: Track['phase']): Track => ({ from: 100, to: 500, shift: 24, phase })

  test('all cards share one clock', () => {
    const x = (phase: Track['phase'], p: number) => trackAt(track(phase), p).x
    expect([0, 0.125, 0.5, 0.875, 1].map((p) => x('stay', p))).toEqual([0, 12, 24, 12, 0])
    expect([0, 0.125, 0.5, 0.875, 1].map((p) => x('leave', p))).toEqual([0, 12, 24, 24, 24])
    expect([0, 0.125, 0.5, 0.875, 1].map((p) => x('arrive', p))).toEqual([24, 24, 24, 12, 0])
  })

  test('starts and ends in the right place', () => {
    ;(['stay', 'leave', 'arrive'] as const).forEach((phase) => {
      expect(trackAt(track(phase), 0).y).toBe(100)
      expect(trackAt(track(phase), 1).y).toBe(500)
    })
  })

  test('leaving cards speed up, arriving cards slow down', () => {
    expect(trackAt(track('stay'), 0.5).y).toBe(300)
    expect(trackAt(track('leave'), 0.5).y).toBe(150)
    expect(trackAt(track('arrive'), 0.5).y).toBe(450)
  })
})

describe('shadowAt', () => {
  test.each([
    [24, 24, 8, 0.25],
    [12, 12, 4, 0.35],
    [-6, 6, 2, 0.4],
    [1.5, 1.5, 0.5, 0.21875],
    [0, 0, 0, 0],
  ])('shift %p', (x, blur, dy, alpha) => {
    const shadow = shadowAt(x)
    expect(shadow.blur).toBeCloseTo(blur)
    expect(shadow.dy).toBeCloseTo(dy)
    expect(shadow.alpha).toBeCloseTo(alpha)
  })
})

describe('stackOrder', () => {
  test('stacks still < moving in the old order < new < gone', () => {
    const before = feed([
      [1, 0],
      [2, 200],
      [3, 400],
      [4, 600],
    ])
    const after = feed([
      [3, 0],
      [2, 200],
      [1, 400],
      [5, 600],
    ])
    const stack = stackOrder(before, after, plan(before, after))
    const [still, first, second, fresh, gone] = [2, 1, 3, 5, 4].map((id) => stack.get(id) as number)

    expect(still).toBe(1)
    expect(first).toBeGreaterThan(still)
    expect(second).toBeGreaterThan(first)
    expect(fresh).toBeGreaterThan(second)
    expect(gone).toBeGreaterThan(fresh)
    expect(gone).toBeLessThan(2000)
  })
})

describe('closingGapAt', () => {
  const gapAt = (before: FeedCards, after: FeedCards, p: number) =>
    closingGapAt(2, before, after, plan(before, after), view, GAP, p)

  test('fills the space between the neighbours', () => {
    const before = feed([
      [1, 0],
      [2, 264],
      [3, 528],
    ])
    const after = feed([
      [1, 0],
      [3, 264],
    ])
    expect(gapAt(before, after, 0)).toEqual({ top: 248, bottom: 512 })
    expect(gapAt(before, after, 0.5)).toEqual({ top: 248, bottom: 380 })
    expect(gapAt(before, after, 1)).toEqual({ top: 248, bottom: 248 })
  })

  test('closes at the post below when there is none above', () => {
    const before = feed([
      [2, 264],
      [3, 528],
    ])
    const after = feed([[3, 528]])
    expect(gapAt(before, after, 0)).toEqual({ top: 248, bottom: 512 })
    expect(gapAt(before, after, 1)).toEqual({ top: 512, bottom: 512 })
  })

  test('closes at the post above when there is none below', () => {
    const before = feed([
      [1, 0],
      [2, 264],
    ])
    const after = feed([[1, 0]])
    expect(gapAt(before, after, 0)).toEqual({ top: 248, bottom: 512 })
    expect(gapAt(before, after, 1)).toEqual({ top: 248, bottom: 248 })
  })

  test('ignores neighbours that leave the screen', () => {
    const before = feed([
      [4, -264],
      [1, 0],
      [2, 264],
      [3, 528],
    ])
    const after = feed([
      [1, -3000],
      [4, 0],
      [3, 264],
    ])
    expect(gapAt(before, after, 1)).toEqual({ top: 248, bottom: 248 })
  })
})
