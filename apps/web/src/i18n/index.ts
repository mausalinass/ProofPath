import { useSyncExternalStore } from 'react'
import catalog from './catalog.json' with { type: 'json' }
export type Language = 'es' | 'en'
const key = 'progress.language'
let memory: Language | undefined
/** Current language; Spanish unless English was chosen. */
function read(): Language {
  if (memory) return memory
  try {
    return localStorage.getItem(key) === 'en' ? 'en' : 'es'
  } catch {
    return 'es'
  }
}
/** Notifies the listener when the language changes in this or another tab. */
function subscribe(listener: () => void) {
  window.addEventListener('progress-language', listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener('progress-language', listener)
    window.removeEventListener('storage', listener)
  }
}
/** Current language, updated when it changes. */
export function useLanguage() {
  return useSyncExternalStore(subscribe, read, () => 'es' as Language)
}
/** Saves the language, keeping it in memory when storage is unavailable, and notifies the page. */
export function setLanguage(language: Language) {
  memory = undefined
  try {
    localStorage.setItem(key, language)
  } catch {
    memory = language
  }
  window.dispatchEvent(new Event('progress-language'))
}
/** Translates a text and fills its placeholders; returns the original when it has no translation. */
export function t(source: string, values: Record<string, string | number> = {}): string {
  const normalized = source.replace(/\s+/g, ' ').trim()
  const entry = Object.hasOwn(catalog, normalized) ? (catalog as Record<string, string[]>)[normalized] : undefined
  return (entry ? entry[read() === 'es' ? 0 : 1] : source).replace(/\{(\w+)\}/g, (whole, key) =>
    Object.hasOwn(values, key) ? String(values[key]) : whole,
  )
}
/** Formats a date, optionally with time, in the current language. */
export function formatDate(value: string, withTime = false) {
  return new Intl.DateTimeFormat(read(), {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' as const } : {}),
  }).format(new Date(value))
}
