import { FeedCards, isOnScreen } from './feedCards'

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
  return { keep: box && isOnScreen(box, view.top, view.bottom) ? 'bottom' : 'underTopbar', id: above }
}
