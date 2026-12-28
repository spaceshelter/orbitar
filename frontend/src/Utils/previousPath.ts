import { History } from 'history'

/** Keeps the path of the page the user was on before the current one. */
export function trackPreviousPath(history: History): { current?: string } {
  const previousPath: { current?: string } = {}
  let path = history.location.pathname
  history.listen(({ location }) => {
    previousPath.current = path
    path = location.pathname
  })
  return previousPath
}
