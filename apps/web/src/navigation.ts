import { useSyncExternalStore } from 'react'
/** Notifies the listener when the address changes; returns the unsubscribe function. */
const subscribe = (listener: () => void) => {
  window.addEventListener('popstate', listener)
  return () => window.removeEventListener('popstate', listener)
}
/** Changes the address without reloading and scrolls to the top. */
export function navigate(path: string) {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}
/** Current path with its query string, updated on navigation. */
export function usePath() {
  return useSyncExternalStore(subscribe, () => window.location.pathname + window.location.search)
}
