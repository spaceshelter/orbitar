import { CardBox, FeedCards, isOnScreen } from './feedCards'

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
