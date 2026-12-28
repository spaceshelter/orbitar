import { createBrowserHistory, createMemoryHistory } from 'history'

import { trackPreviousPath } from './previousPath'

describe('previous path', () => {
  test('is unknown at first', () => {
    expect(trackPreviousPath(createMemoryHistory()).current).toBeUndefined()
  })

  test('is the page before the current one', () => {
    const history = createMemoryHistory()
    const previousPath = trackPreviousPath(history)
    history.push('/all')
    history.push('/p5')
    expect(previousPath.current).toBe('/all')
    history.back()
    expect(previousPath.current).toBe('/p5')
  })

  test('survives a comment link inside the post', () => {
    const history = createMemoryHistory()
    const previousPath = trackPreviousPath(history)
    history.push('/all')
    history.push('/p5')
    history.push('/p5#7')
    history.back()
    history.back()
    expect(history.location.pathname).toBe('/all')
    expect(previousPath.current).toBe('/p5')
  })

  test('is updated before listeners added later', () => {
    const history = createMemoryHistory({ initialEntries: ['/all'] })
    const previousPath = trackPreviousPath(history)
    let seen: string | undefined
    history.listen(() => (seen = previousPath.current))
    history.push('/p5')
    expect(seen).toBe('/all')
  })

  test('tells Forward from Back', async () => {
    const history = createBrowserHistory()
    const previousPath = trackPreviousPath(history)
    const travel = (delta: number) =>
      new Promise<void>((resolve) => {
        const stop = history.listen(() => {
          stop()
          resolve()
        })
        history.go(delta)
      })
    history.push('/p5')
    history.push('/all')
    await travel(-1)
    expect(previousPath).toEqual({ current: '/all', isForward: false })
    await travel(1)
    expect(previousPath).toEqual({ current: '/p5', isForward: true })
    await travel(-2)
    expect(previousPath).toEqual({ current: '/all', isForward: false })
  })
})
