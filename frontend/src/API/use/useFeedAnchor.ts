import { MutableRefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

import { flushSync } from 'react-dom'

import { useAppState } from '../../AppState/AppState'
import { extractPost } from '../../Components/ReloadOnUpdate'
import { scrollUnderTopbar } from '../../Utils/utils'
import { cardId, feedCardElements, FeedCards, isOnScreen, readFeedCards } from './feedCards'
import { startFeedTransition } from './feedTransition'

/** Shows the fresh feed by calling `update`. */
export type ApplyFresh = (update: () => void) => void

/** What stays in place when the fresh feed replaces the cached one. */
export type Anchor = { keep: 'top' | 'bottom' | 'underTopbar'; id: number } | { keep: 'pageTop' }

/**
 * @param openedId the post the user comes back from
 * @param old the cached feed
 * @param freshIds posts of the fresh feed
 * @param view edges of the visible part of the window
 */
export function findAnchor(
  openedId: number,
  old: FeedCards,
  freshIds: number[],
  view: { top: number; bottom: number },
): Anchor | null {
  const hasCachedFeed = old.order.length > 0
  const openedIndex = old.order.indexOf(openedId)
  if (hasCachedFeed && openedIndex === -1) {
    // opened from somewhere else, e.g. from a link in a comment
    return null
  }
  if (freshIds.includes(openedId)) {
    return { keep: hasCachedFeed ? 'top' : 'underTopbar', id: openedId }
  }
  // only posts above: the user has already seen them
  const above = old.order
    .slice(0, Math.max(0, openedIndex))
    .reverse()
    .find((id) => freshIds.includes(id))
  if (above === undefined) {
    return { keep: 'pageTop' }
  }
  const box = old.boxes.get(above)
  // below the screen means that the user has scrolled up in the meantime
  return { keep: box && box.bottom > view.top ? 'bottom' : 'underTopbar', id: above }
}

const topbarHeight = () => document.getElementById('topbar')?.offsetHeight || 0

function scrollToAnchor(anchor: Anchor, old: FeedCards) {
  if (anchor.keep === 'pageTop') {
    window.scrollTo({ top: 0 })
    return
  }
  const { id, keep } = anchor
  if (keep === 'underTopbar') {
    scrollUnder(id)
    return
  }
  const before = old.boxes.get(id)
  const after = readFeedCards().boxes.get(id)
  if (before && after) {
    window.scrollBy(0, after[keep] - before[keep])
  }
}

/** Shows the fresh feed and scrolls so that the opened post, or the one above it, stays in place. */
function swapFeed(openedId: number, update: () => void) {
  const old = readFeedCards()
  // the new cards have to be in the page before they can be measured
  flushSync(update)
  const view = { top: topbarHeight(), bottom: window.innerHeight }
  const anchor = findAnchor(openedId, old, readFeedCards().order, view)
  if (anchor) {
    scrollToAnchor(anchor, old)
  }
}

function scrollUnder(id: number) {
  const card = feedCardElements().find((element) => cardId(element) === id)
  if (card) {
    scrollUnderTopbar(card)
  }
}

/**
 * Corrects the scroll position that the browser restores after Back or Forward. It does that before the first frame, but
 * the page can be shorter than it was:
 * - What was unfolded in the feed is folded again, so the opened post can be off screen (corrected only after Back).
 * - Long posts are cut right after they are added to the page. Firefox restores the position before that and then
 *   changes it to follow the content (scroll anchoring).
 */
function useRestoredScroll(isRestored: boolean, opened: { id: number | null }) {
  useLayoutEffect(() => {
    if (!isRestored) {
      return
    }
    const openedId = opened.id
    const showOpened = () => {
      const { boxes } = readFeedCards()
      const box = openedId === null ? undefined : boxes.get(openedId)
      if (openedId !== null && box && !isOnScreen(box, topbarHeight(), window.innerHeight)) {
        scrollUnder(openedId)
      }
    }
    const { style } = document.documentElement
    const reset = () => {
      style.overflowAnchor = ''
    }
    style.overflowAnchor = 'none'
    const frame = requestAnimationFrame(() => {
      // reads the layout with the cut posts, so Firefox has nothing to follow afterwards
      showOpened()
      reset()
    })
    return () => {
      cancelAnimationFrame(frame)
      reset()
    }
  }, [isRestored, opened])
}

/**
 * After going back from a post to the feed, keeps that post in place when the fresh feed replaces the cached one.
 * Pass the result to `useFeed`.
 */
export function useFeedAnchor(): MutableRefObject<ApplyFresh | undefined> {
  const { previousPath } = useAppState()
  const { key, pathname, search } = useLocation()
  const navigationType = useNavigationType()

  const [isRestored] = useState(navigationType === 'POP')
  // only for the history entry this feed was opened with, and only for its first fresh feed
  const [opened] = useState(() => ({
    id: isRestored && !previousPath.isForward ? extractPost(previousPath.current || '') : null,
    key,
  }))
  useRestoredScroll(isRestored, opened)

  const page = useRef('')
  page.current = pathname + search

  const transition = useRef<ReturnType<typeof startFeedTransition>>(null)
  const applyFresh = useRef<ApplyFresh>()
  applyFresh.current = (update) => {
    const openedId = opened.key === key ? opened.id : null
    opened.id = null

    const { order } = readFeedCards()
    if (openedId === null || (order.length > 0 && !order.includes(openedId))) {
      update()
      return
    }
    const startPage = page.current
    const swap = () => {
      // the animation starts with a delay, the user may have left the feed or opened another page of it by then
      if (applyFresh.current && page.current === startPage) {
        swapFeed(openedId, update)
      }
    }
    transition.current = order.length > 0 ? startFeedTransition(swap) : null
    if (!transition.current) {
      swap()
    }
  }

  useEffect(
    () => () => {
      // a response that arrives later must not scroll the next page
      applyFresh.current = undefined
      transition.current?.skip()
    },
    [],
  )

  return applyFresh
}
