import { feedCardElements, isOnScreen, readFeedCards } from './feedCards'

const setRect = (el: Element, top: number, bottom: number) => {
  el.getBoundingClientRect = () => ({ left: 10, right: 510, top, bottom, width: 500, height: bottom - top }) as DOMRect
}

const addCard = (parent: Element, id: number, top = 0, bottom = 0) => {
  const card = document.createElement('div')
  card.dataset.postId = String(id)
  setRect(card, top, bottom)
  parent.appendChild(card)
  return card
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('feed cards', () => {
  test('lists cards in page order', () => {
    ;[3, 1, 2].forEach((id) => addCard(document.body, id))
    expect(readFeedCards().order).toEqual([3, 1, 2])
  })

  test('ignores a post expanded inside another post', () => {
    const outer = addCard(document.body, 1)
    const content = outer.appendChild(document.createElement('div'))
    addCard(content, 9)

    expect(readFeedCards().order).toEqual([1])
    expect(feedCardElements()).toEqual([outer])
  })

  test('measures cards without their padding', () => {
    const card = addCard(document.body, 1, 100, 400)
    card.style.padding = '16px 16px 48px'

    expect(readFeedCards().boxes.get(1)).toEqual({ left: 26, right: 494, top: 116, bottom: 352, height: 236 })
  })

  test('is on screen when any part is between the edges', () => {
    const box = (top: number, bottom: number) => ({ left: 0, right: 0, top, bottom, height: bottom - top })

    expect(isOnScreen(box(-100, 60), 59, 800)).toBe(true)
    expect(isOnScreen(box(-100, 59), 59, 800)).toBe(false)
    expect(isOnScreen(box(799, 900), 59, 800)).toBe(true)
    expect(isOnScreen(box(800, 900), 59, 800)).toBe(false)
  })
})
