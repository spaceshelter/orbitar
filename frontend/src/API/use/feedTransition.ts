import { CardBox, cardId, feedCardElements, FeedCards, isOnScreen, readFeedCards } from './feedCards'

export type View = { width: number; height: number }

/** Way of a card from its old place to the new one. `from` and `to` are the top of its text, `shift` is sideways. */
export type Track = { from: number; to: number; shift: number; phase: 'stay' | 'leave' | 'arrive' }

/** Padding of a card while it's animated. The upper part is taken from the gap between the cards. */
const PAD = 16
const MAX_SHIFT = 24
/** How far past the edge a card has to go to hide its shadow. */
const SHADOW_ROOM = 36
/** Part of the time in which cards lift off or land. */
const RAMP = 0.25

const easeIn = (t: number) => t ** 3
const easeOut = (t: number) => 1 - (1 - t) ** 3
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t))
const smooth = (t: number) => t * t * (3 - 2 * t)

const EASING = { stay: easeInOut, leave: easeIn, arrive: easeOut }

const moves = ({ from, to }: Track) => Math.abs(to - from) > 1

function planTrack(before: CardBox | undefined, after: CardBox, view: View, gap: number): Track {
  const wasVisible = !!before && isOnScreen(before, 0, view.height)
  const isVisible = isOnScreen(after, 0, view.height)
  if (!before || (!wasVisible && !isVisible)) {
    return { from: after.top, to: after.top, shift: 0, phase: 'stay' }
  }
  // no matter how far a card really goes, its way ends just past the edge
  const past = (isAbove: boolean) =>
    isAbove ? -(after.height + gap - PAD + SHADOW_ROOM) : view.height + PAD + SHADOW_ROOM
  if (!isVisible) {
    return { from: before.top, to: past(after.top < before.top), shift: 0, phase: 'leave' }
  }
  if (!wasVisible) {
    return { from: past(before.top < after.top), to: after.top, shift: 0, phase: 'arrive' }
  }
  return { from: before.top, to: after.top, shift: 0, phase: 'stay' }
}

/** Ways of all cards of the new feed. */
export function planTracks(before: FeedCards, after: FeedCards, view: View, gap: number): Map<number, Track> {
  const tracks = new Map<number, Track>()
  after.boxes.forEach((box, id) => tracks.set(id, planTrack(before.boxes.get(id), box, view, gap)))

  // cards that pass each other lift off: the ones going up to the left, the ones going down to the right
  const moving = Array.from(tracks.values()).filter(moves)
  if (moving.some(({ from, to }) => to < from) && moving.some(({ from, to }) => to > from)) {
    // the text must not go past the edge of the screen
    const margins = Array.from(after.boxes.values(), ({ left, right }) => Math.min(left, view.width - right))
    const shift = Math.max(0, Math.min(MAX_SHIFT, ...margins))
    moving.forEach((track) => (track.shift = track.to < track.from ? -shift : shift))
  }
  return tracks
}

/** Place of a card at the moment `p` (0..1): `x` is relative to its column, `y` is the top of its text. */
export function trackAt({ from, to, shift, phase }: Track, p: number): { x: number; y: number } {
  // the same moment for all cards; the ones off screen are already, or still, in the air
  const liftOff = phase === 'arrive' ? 1 : p / RAMP
  const landing = phase === 'leave' ? 1 : (1 - p) / RAMP
  return {
    x: shift * smooth(Math.min(1, liftOff, landing)),
    y: from + (to - from) * EASING[phase](p),
  }
}

/** The further a card is shifted, the higher it is: its shadow gets larger, softer and paler. */
export function shadowAt(x: number): { blur: number; dy: number; alpha: number } {
  const height = Math.abs(x)
  // without fading out, a card that has landed keeps a hairline around it
  const fade = Math.min(1, height / 3)
  return { blur: height, dy: height / 3, alpha: (0.45 - 0.2 * (height / MAX_SHIFT)) * fade }
}

/** Layers (z-index) of the cards. */
export function stackOrder(before: FeedCards, after: FeedCards, tracks: Map<number, Track>): Map<number, number> {
  const layers = new Map<number, number>()
  const count = before.order.length
  before.order.forEach((id, index) => {
    const track = tracks.get(id)
    if (!track) {
      layers.set(id, count + 3)
    } else {
      layers.set(id, moves(track) ? index + 2 : 1)
    }
  })
  after.order.filter((id) => !before.boxes.has(id)).forEach((id) => layers.set(id, count + 2))
  return layers
}

/** Edges of the space that a card gone from the page still takes between its neighbours at the moment `p` (0..1). */
export function closingGapAt(
  id: number,
  before: FeedCards,
  after: FeedCards,
  tracks: Map<number, Track>,
  view: View,
  gap: number,
  p: number,
): { top: number; bottom: number } {
  const place = (neighbour: number | undefined) => {
    const box = neighbour === undefined ? undefined : after.boxes.get(neighbour)
    const track = neighbour === undefined ? undefined : tracks.get(neighbour)
    return box && track && { top: trackAt(track, p).y - PAD, bottom: trackAt(track, p).y + box.height + gap - PAD }
  }
  const isVisible = (other: number) => {
    const box = after.boxes.get(other)
    return !!box && isOnScreen(box, 0, view.height)
  }
  const index = before.order.indexOf(id)
  const above = place(before.order.slice(0, index).reverse().find(isVisible))
  const below = place(before.order.slice(index + 1).find(isVisible))

  const box = before.boxes.get(id)
  const height = ((box?.height || 0) + gap) * (1 - easeInOut(p))
  const top = above?.bottom ?? (below ? below.top - height : (box?.top || 0) - PAD)
  return { top, bottom: below?.top ?? top + height }
}

const MOVE_DURATION = 250
const SWITCH_OFF_DURATION = 150
const STEPS = 40
/** Height of the line that a post gone from the page turns into. */
const LINE = 2

// not in the DOM types of our TypeScript version yet
type ViewTransition = { ready: Promise<void>; finished: Promise<void>; skipTransition: () => void }
type ViewTransitionDocument = { startViewTransition?: (update: () => void) => ViewTransition }

type Layout = { gap: number; side: number }

/** Moments from 0 to 1 */
const moments = Array.from({ length: STEPS + 1 }, (_, step) => step / STEPS)

const rgb = (color: string) => (color.match(/[\d.]+/g) || ['0', '0', '0']).slice(0, 3).join(', ')

const group = (id: number) => `::view-transition-group(post-${id})`

function animatePart(pseudoElement: string, keyframes: Keyframe[], duration: number): Animation {
  return document.documentElement.animate(keyframes, { duration, fill: 'both', easing: 'linear', pseudoElement })
}

function readLayout(card: HTMLElement): Layout {
  const { left, right } = card.getBoundingClientRect()
  return {
    gap: parseFloat(getComputedStyle(card).marginBottom) || 0,
    // a card must not get wider than the window
    side: Math.max(0, Math.min(PAD, left, document.documentElement.clientWidth - right)),
  }
}

/** Names a card and gives it a background. The gap below it becomes a part of the card, the text doesn't move. */
function prepareCard(card: HTMLElement, { gap, side }: Layout) {
  card.style.setProperty('view-transition-name', `post-${cardId(card)}`)
  card.style.margin = `${-PAD}px ${-side}px ${PAD}px`
  card.style.padding = `${PAD}px ${side}px ${gap - PAD}px`
  card.style.backgroundColor = `rgba(${rgb(getComputedStyle(document.body).backgroundColor)}, 0.8)`
}

function clean(element: HTMLElement) {
  ;['view-transition-name', 'margin', 'padding', 'background-color'].forEach((name) =>
    element.style.removeProperty(name),
  )
}

/** Styles that don't change during the animation. */
function transitionStyles(before: FeedCards, after: FeedCards, tracks: Map<number, Track>): string {
  const background = `rgb(${rgb(getComputedStyle(document.body).backgroundColor)})`
  const styles = [
    '::view-transition-group(*) { animation: none }',
    '::view-transition-old(*) { animation: none; opacity: 0 }',
    '::view-transition-new(*) { animation: none; opacity: 1 }',
    '::view-transition-group(root) { z-index: 0 }',
    '::view-transition-group(topbar) { z-index: 2000 }',
  ]
  stackOrder(before, after, tracks).forEach((layer, id) => {
    const track = tracks.get(id)
    const isSolid = !!track && !!before.boxes.get(id) && !moves(track)
    styles.push(`${group(id)} { z-index: ${layer}; ${isSolid ? `background-color: ${background}` : ''} }`)
    if (!track) {
      styles.push(`${group(id)} { transform-origin: top center }`)
      styles.push(`::view-transition-old(post-${id}) { opacity: 1; background-color: ${background} }`)
    }
  })
  return styles.join('\n')
}

function animateCard(id: number, box: CardBox, track: Track, side: number): Animation {
  const keyframes = moments.map((p) => {
    const { x, y } = trackAt(track, p)
    const { blur, dy, alpha } = shadowAt(x)
    return {
      transform: `translate(${box.left - side + x}px, ${y - PAD}px)`,
      boxShadow: `0 ${dy}px ${blur}px rgba(0, 0, 0, ${alpha})`,
    }
  })
  return animatePart(group(id), keyframes, MOVE_DURATION)
}

/** A post gone from the page collapses to a line, which then shrinks to a dot, like an old TV switching off. */
function animateGoneCard(
  id: number,
  box: CardBox,
  { gap, side }: Layout,
  closingGap: (p: number) => { top: number; bottom: number },
): Animation[] {
  const duration = MOVE_DURATION + SWITCH_OFF_DURATION
  const moved = MOVE_DURATION / duration
  const ink = rgb(getComputedStyle(document.body).color)
  const place = (y: number, height: number, width = 1) =>
    `translate(${box.left - side}px, ${y}px) scale(${width}, ${height / (box.height + gap)})`
  // the line ends up in the middle between the texts
  const lineTop = closingGap(1).top - (gap / 2 - PAD)

  const collapse = moments.map((p) => {
    const { top, bottom } = closingGap(p)
    return {
      offset: p * moved,
      transform: place(top - (gap / 2 - PAD) * easeInOut(p), Math.max(LINE, bottom - top)),
      backgroundColor: `rgba(${ink}, ${Math.max(0, (p - 0.92) / 0.08) * 0.35})`,
      opacity: 1,
    }
  })
  const switchOff = [
    { offset: moved + (1 - moved) * 0.75, transform: place(lineTop, LINE, 0.008), opacity: 1 },
    { offset: 1, transform: place(lineTop, LINE, 0.004), opacity: 0 },
  ].map((keyframe) => ({ ...keyframe, backgroundColor: `rgba(${ink}, 1)` }))
  const text = [
    { offset: 0, opacity: 1 },
    { offset: 0.92 * moved, opacity: 1 },
    { offset: moved, opacity: 0 },
    { offset: 1, opacity: 0 },
  ]
  return [
    animatePart(group(id), [...collapse, ...switchOff], duration),
    animatePart(`::view-transition-old(post-${id})`, text, duration),
  ]
}

/**
 * Animates the cards of the feed from their old places to the new ones.
 * @param swap shows the new feed and corrects the scroll position; called when the browser is ready for it
 * @returns null if there is no animation: not supported or not wanted by the user. `swap` isn't called then.
 */
export function startFeedTransition(swap: () => void): { skip: () => void } | null {
  const viewDocument = document as unknown as ViewTransitionDocument
  const cards = feedCardElements()
  if (
    !viewDocument.startViewTransition ||
    !cards.length ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return null
  }

  const layout = readLayout(cards[0])
  const prepared = new Set<HTMLElement>()
  const prepareCards = () =>
    feedCardElements()
      .filter((card) => !prepared.has(card))
      .forEach((card) => {
        prepareCard(card, layout)
        prepared.add(card)
      })
  prepareCards()
  const topbar = document.getElementById('topbar')
  if (topbar) {
    topbar.style.setProperty('view-transition-name', 'topbar')
    prepared.add(topbar)
  }

  const styles = document.createElement('style')
  const animations: Animation[] = []
  let animate: () => void = () => undefined

  const transition = viewDocument.startViewTransition(() => {
    const before = readFeedCards()
    swap()
    prepareCards()
    const after = readFeedCards()
    const view = { width: document.documentElement.clientWidth, height: window.innerHeight }
    const tracks = planTracks(before, after, view, layout.gap)

    styles.textContent = transitionStyles(before, after, tracks)
    document.head.appendChild(styles)

    animate = () => {
      after.boxes.forEach((box, id) => {
        const track = tracks.get(id)
        if (track) {
          animations.push(animateCard(id, box, track, layout.side))
        }
        if (!before.boxes.has(id)) {
          animations.push(
            animatePart(`::view-transition-new(post-${id})`, [{ opacity: 0 }, { opacity: 1 }], MOVE_DURATION),
          )
        }
      })
      before.boxes.forEach((box, id) => {
        if (!after.boxes.has(id) && isOnScreen(box, 0, view.height)) {
          animations.push(
            ...animateGoneCard(id, box, layout, (p) => closingGapAt(id, before, after, tracks, view, layout.gap, p)),
          )
        }
      })
    }
  })

  const cleanUp = () => {
    // a finished animation would be applied again to a card with the same name
    animations.forEach((animation) => animation.cancel())
    prepared.forEach(clean)
    styles.remove()
  }
  // not ready means that the browser has skipped the animation, e.g. in a background tab
  transition.ready.then(
    () => animate(),
    () => undefined,
  )
  transition.finished.then(cleanUp, cleanUp)

  return { skip: () => transition.skipTransition() }
}
