import React from 'react'

import { createRoot, Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'

import { scrollUnderTopbar } from '../../Utils/utils'
import { FeedCards } from './feedCards'
import { startFeedTransition } from './feedTransition'
import { ApplyFresh, findAnchor, useFeedAnchor } from './useFeedAnchor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockAppState: { previousPath: { current?: string; isForward?: boolean } } = { previousPath: {} }
let mockNavigationType = 'POP'
let mockLocation = { key: 'feed', pathname: '/all', search: '' }

jest.mock('../../AppState/AppState', () => ({ useAppState: () => mockAppState }))
jest.mock('react-router-dom', () => ({
  useLocation: () => mockLocation,
  useNavigationType: () => mockNavigationType,
}))
jest.mock('./feedTransition', () => ({ startFeedTransition: jest.fn() }))
jest.mock('../../Utils/utils', () => ({ scrollUnderTopbar: jest.fn() }))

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

  test("doesn't scroll down to a post below the screen", () => {
    const scrolledUp = feed([
      [1, 100, 800],
      [2, 900, 1100],
      [3, 1164, 1300],
    ])
    expect(findAnchor(3, scrolledUp, [1, 2], view)).toEqual({ keep: 'bottom', id: 2 })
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

describe('useFeedAnchor', () => {
  type Card = [id: number, top: number, bottom: number]
  const cached: Card[] = [
    [1, 60, 236],
    [2, 300, 500],
    [3, 564, 900],
  ]
  let container: HTMLDivElement
  let feedElement: HTMLDivElement
  let root: Root
  let apply: { current?: ApplyFresh }

  const show = (cards: Card[]) => {
    feedElement.innerHTML = ''
    cards.forEach(([id, top, bottom]) => {
      const card = feedElement.appendChild(document.createElement('div'))
      card.dataset.postId = String(id)
      card.getBoundingClientRect = () => ({ left: 0, right: 500, top, bottom, height: bottom - top }) as DOMRect
    })
  }

  const Feed = () => {
    apply = useFeedAnchor()
    return null
  }
  const render = () => act(() => root.render(<Feed />))
  const freshFeed = (cards: Card[]) => {
    const update = jest.fn(() => show(cards))
    act(() => apply.current?.(update))
    expect(update).toHaveBeenCalledTimes(1)
  }

  beforeEach(() => {
    mockAppState.previousPath = { current: '/s/site/p2', isForward: false }
    mockNavigationType = 'POP'
    mockLocation = { key: 'feed', pathname: '/all', search: '' }
    ;(startFeedTransition as jest.Mock).mockReset().mockReturnValue(null)
    window.scrollBy = jest.fn()
    window.scrollTo = jest.fn()
    ;(scrollUnderTopbar as jest.Mock).mockClear()
    container = document.body.appendChild(document.createElement('div'))
    feedElement = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
    show(cached)
  })

  afterEach(() => {
    act(() => root.unmount())
    document.body.innerHTML = ''
  })

  const expectNoScrolling = () => {
    expect(window.scrollBy).not.toHaveBeenCalled()
    expect(window.scrollTo).not.toHaveBeenCalled()
    expect(scrollUnderTopbar).not.toHaveBeenCalled()
  }

  test('keeps the opened post in place', () => {
    render()
    freshFeed([
      [3, 60, 396],
      [1, 460, 636],
      [2, 700, 900],
    ])
    expect(window.scrollBy).toHaveBeenCalledWith(0, 400)
  })

  test('keeps the bottom edge of the post above', () => {
    render()
    freshFeed([
      [3, 60, 260],
      [1, 324, 500],
    ])
    expect(window.scrollBy).toHaveBeenCalledWith(0, 264)
  })

  test('shows the top of the page when no post above is left', () => {
    render()
    freshFeed([[3, 60, 260]])
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 })
  })

  test('shows the opened post under the top bar when there is no cached feed', () => {
    show([])
    render()
    freshFeed([
      [1, 60, 236],
      [2, 300, 500],
    ])
    expect(scrollUnderTopbar).toHaveBeenCalledWith(feedElement.children[1])
  })

  test('does nothing unless we came back', () => {
    mockNavigationType = 'PUSH'
    render()
    freshFeed([[2, 700, 900]])
    expectNoScrolling()
  })

  test('does nothing after going forward from a post', () => {
    mockAppState.previousPath.isForward = true
    render()
    freshFeed([[2, 700, 900]])
    expectNoScrolling()
  })

  test("does nothing when the previous page wasn't a post", () => {
    mockAppState.previousPath.current = '/u/someone'
    render()
    freshFeed([[2, 700, 900]])
    expectNoScrolling()
  })

  test("does nothing when the post wasn't in this feed", () => {
    mockAppState.previousPath.current = '/p77'
    render()
    freshFeed([[2, 700, 900]])
    expectNoScrolling()
  })

  test('works once', () => {
    render()
    freshFeed([[2, 700, 900]])
    ;(window.scrollBy as jest.Mock).mockClear()
    freshFeed([[2, 100, 300]])
    expectNoScrolling()
  })

  test('opens another page of the feed normally after a failed request', () => {
    render()
    mockLocation = { key: 'page 2', pathname: '/all', search: '?page=2' }
    render()
    freshFeed([[2, 700, 900]])
    expectNoScrolling()
  })

  test('ignores a response that arrives after leaving the feed', () => {
    render()
    act(() => root.unmount())
    expect(apply.current).toBeUndefined()
    root = createRoot(container)
  })

  describe('restored position', () => {
    // what was unfolded in the feed is folded again after going back, so the browser may restore a wrong position
    const frames = async () => {
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
      }
    }
    const openedCard = () => feedElement.querySelector('[data-post-id="2"]')

    test.each([
      ['above', -900, -100],
      ['below', 900, 1100],
    ])('shows the opened post when it is %s the screen', async (_, top, bottom) => {
      show([[2, top, bottom]])
      ;(scrollUnderTopbar as jest.Mock).mockImplementation(() => show([[2, 69, 269]]))
      const card = openedCard()
      render()
      await frames()
      expect(scrollUnderTopbar).toHaveBeenCalledTimes(1)
      expect(scrollUnderTopbar).toHaveBeenCalledWith(card)
    })

    test('keeps it when the opened post is on the screen', async () => {
      show([[2, -300, 100]])
      render()
      await frames()
      expectNoScrolling()
    })

    test("keeps it when the post isn't in this feed", async () => {
      show([[1, -900, -100]])
      render()
      await frames()
      expectNoScrolling()
    })

    test('keeps it after going forward from the post', async () => {
      mockAppState.previousPath.isForward = true
      show([[2, -900, -100]])
      render()
      await frames()
      expectNoScrolling()
    })

    test("doesn't scroll when the feed is opened with a link", async () => {
      mockNavigationType = 'PUSH'
      show([[2, -900, -100]])
      render()
      await frames()
      expectNoScrolling()
    })
  })

  describe('scroll anchoring', () => {
    const { style } = document.documentElement
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

    test('is off until the cached feed is shown', async () => {
      render()
      expect(style.overflowAnchor).toBe('none')
      await frame()
      await frame()
      await frame()
      expect(style.overflowAnchor).toBe('')
    })

    test('is on again when the feed is left early', () => {
      render()
      act(() => root.unmount())
      expect(style.overflowAnchor).toBe('')
      root = createRoot(container)
    })

    test('stays on unless we came back', () => {
      style.overflowAnchor = ''
      mockNavigationType = 'PUSH'
      render()
      expect(style.overflowAnchor).toBe('')
    })
  })

  describe('with animation', () => {
    const skip = jest.fn()
    let swap: () => void

    beforeEach(() => {
      skip.mockClear()
      ;(startFeedTransition as jest.Mock).mockImplementation((callback: () => void) => {
        swap = callback
        return { skip }
      })
    })

    test('swaps the feed when the animation is ready', () => {
      render()
      const update = jest.fn(() => show([[2, 700, 900]]))
      act(() => apply.current?.(update))
      expect(update).not.toHaveBeenCalled()
      act(() => swap())
      expect(update).toHaveBeenCalledTimes(1)
      expect(window.scrollBy).toHaveBeenCalledWith(0, 400)
    })

    test("doesn't animate when there is no cached feed", () => {
      show([])
      render()
      freshFeed([[2, 700, 900]])
      expect(startFeedTransition).not.toHaveBeenCalled()
    })

    test('stops the animation when leaving the feed', () => {
      render()
      act(() => apply.current?.(jest.fn()))
      act(() => root.unmount())
      expect(skip).toHaveBeenCalled()
      root = createRoot(container)
    })

    test("doesn't show the old page when another page of the feed is opened before the swap", () => {
      render()
      const update = jest.fn(() => show([[2, 700, 900]]))
      act(() => apply.current?.(update))
      mockLocation = { key: 'page 2', pathname: '/all', search: '?page=2' }
      render()
      act(() => swap())
      expect(update).not.toHaveBeenCalled()
      expectNoScrolling()
    })

    test('shows the fresh feed when the same page is opened again before the swap', () => {
      render()
      const update = jest.fn(() => show([[2, 700, 900]]))
      act(() => apply.current?.(update))
      mockLocation = { key: 'again', pathname: '/all', search: '' }
      render()
      act(() => swap())
      expect(update).toHaveBeenCalledTimes(1)
    })

    test("doesn't scroll the next page when the feed is left before the swap", () => {
      render()
      act(() => apply.current?.(() => show([[2, 700, 900]])))
      act(() => root.unmount())
      act(() => swap())
      expectNoScrolling()
      root = createRoot(container)
    })
  })
})
