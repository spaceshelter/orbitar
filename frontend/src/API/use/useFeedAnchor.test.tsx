import { FeedCards } from './feedCards'
import { findAnchor } from './useFeedAnchor'

const view = { top: 59, bottom: 800 }

const feed = (cards: [id: number, top: number, bottom: number][]): FeedCards => ({
  order: cards.map(([id]) => id),
  boxes: new Map(cards.map(([id, top, bottom]) => [id, { left: 0, right: 500, top, bottom, height: bottom - top }])),
})

describe('findAnchor', () => {
  const old = feed([
    [1, 60, 100],
    [2, 164, 236],
    [3, 300, 500],
    [4, 564, 900],
  ])

  test('keeps the opened post', () => {
    expect(findAnchor(3, old, [4, 3, 1, 2], view)).toEqual({ keep: 'top', id: 3 })
  })

  test('falls back to the nearest post above', () => {
    expect(findAnchor(3, old, [4, 2, 1], view)).toEqual({ keep: 'bottom', id: 2 })
  })

  test('skips posts above that are gone too', () => {
    expect(findAnchor(3, old, [4, 1], view)).toEqual({ keep: 'bottom', id: 1 })
  })

  test('brings a post hidden behind the top bar into view', () => {
    const scrolled = feed([
      [1, -200, -24],
      [2, -20, 40],
      [3, 104, 300],
      [4, 364, 700],
    ])
    expect(findAnchor(3, scrolled, [2, 4], view)).toEqual({ keep: 'underTopbar', id: 2 })
  })

  test('never picks a post below', () => {
    expect(findAnchor(3, old, [4, 8], view)).toEqual({ keep: 'pageTop' })
  })

  test("ignores a post that wasn't in this feed", () => {
    expect(findAnchor(7, old, [7, 1], view)).toBeNull()
  })

  test('shows the opened post when there is no cached feed', () => {
    expect(findAnchor(3, feed([]), [4, 3], view)).toEqual({ keep: 'underTopbar', id: 3 })
  })

  test('shows the top of the page when there is no cached feed and the post is gone', () => {
    expect(findAnchor(3, feed([]), [4], view)).toEqual({ keep: 'pageTop' })
  })
})
