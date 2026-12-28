/** Position of a post card in the window, without the card's own padding. */
export type CardBox = { left: number; top: number; right: number; bottom: number; height: number }

export type FeedCards = { order: number[]; boxes: Map<number, CardBox> }

const CARD = '[data-post-id]'

export const cardId = (card: HTMLElement) => Number(card.dataset.postId)

/** Post cards on the page, except posts expanded inside other posts. */
export function feedCardElements(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(CARD)).filter((card) => !card.parentElement?.closest(CARD))
}

function measure(card: HTMLElement): CardBox {
  const rect = card.getBoundingClientRect()
  const style = getComputedStyle(card)
  const padding = (side: string) => parseFloat(style.getPropertyValue(`padding-${side}`)) || 0
  const top = rect.top + padding('top')
  const bottom = rect.bottom - padding('bottom')
  return { left: rect.left + padding('left'), right: rect.right - padding('right'), top, bottom, height: bottom - top }
}

export function readFeedCards(): FeedCards {
  const cards = feedCardElements()
  return { order: cards.map(cardId), boxes: new Map(cards.map((card) => [cardId(card), measure(card)])) }
}

export function isOnScreen(box: CardBox, top: number, bottom: number): boolean {
  return box.bottom > top && box.top < bottom
}
