import { useSyncExternalStore } from 'react'
const key = 'progress.motion'
/** Notifies the listener when a preference changes in this or another tab. */
function subscribe(listener: () => void) {
  window.addEventListener('progress-preferences', listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener('progress-preferences', listener)
    window.removeEventListener('storage', listener)
  }
}
/** Tells whether motion is enabled; it is unless the user turned it off. */
function snapshot() {
  try {
    return localStorage.getItem(key) !== 'off'
  } catch {
    return true
  }
}
/** Current motion preference, updated when it changes. */
export function useMotionPreference() {
  return useSyncExternalStore(subscribe, snapshot, () => true)
}
/** Saves the motion preference and notifies the page. */
export function setMotionPreference(enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off')
  } catch {
    /* Browser storage may be unavailable. */
  }
  window.dispatchEvent(new Event('progress-preferences'))
}
