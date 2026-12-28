import { History } from 'history'

export type PreviousPath = {
  current?: string
  /** The user got from there by going forward: with a link or with the Forward button. */
  isForward?: boolean
}

// the history library numbers its entries
const entryIndex = (): number | undefined => window.history.state?.idx

/** Keeps the path of the page the user was on before the current one. */
export function trackPreviousPath(history: History): PreviousPath {
  const previousPath: PreviousPath = {}
  let path = history.location.pathname
  let index = entryIndex()
  history.listen(({ location }) => {
    const newIndex = entryIndex()
    previousPath.current = path
    previousPath.isForward = index !== undefined && newIndex !== undefined && newIndex > index
    path = location.pathname
    index = newIndex
  })
  return previousPath
}
