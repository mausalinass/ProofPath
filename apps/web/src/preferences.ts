import { useSyncExternalStore } from 'react'
const key = 'progress.motion'
function subscribe(listener: () => void) {
  window.addEventListener('progress-preferences', listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener('progress-preferences', listener)
    window.removeEventListener('storage', listener)
  }
}
function snapshot() {
  try {
    return localStorage.getItem(key) !== 'off'
  } catch {
    return true
  }
}
export function useMotionPreference() {
  return useSyncExternalStore(subscribe, snapshot, () => true)
}
export function setMotionPreference(enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off')
  } catch {
    /* Browser storage may be unavailable. */
  }
  window.dispatchEvent(new Event('progress-preferences'))
}
