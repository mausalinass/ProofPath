import { useSyncExternalStore } from 'react'
import catalog from './catalog.json' with { type: 'json' }
export type Language = 'es' | 'en'
const key = 'progress.language'
let memory: Language | undefined
function read(): Language {
  if (memory) return memory
  try {
    return localStorage.getItem(key) === 'en' ? 'en' : 'es'
  } catch {
    return 'es'
  }
}
function subscribe(listener: () => void) {
  window.addEventListener('progress-language', listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener('progress-language', listener)
    window.removeEventListener('storage', listener)
  }
}
export function useLanguage() {
  return useSyncExternalStore(subscribe, read, () => 'es' as Language)
}
export function setLanguage(language: Language) {
  memory = undefined
  try {
    localStorage.setItem(key, language)
  } catch {
    memory = language
  }
  window.dispatchEvent(new Event('progress-language'))
}
export function t(source: string, values: Record<string, string | number> = {}): string {
  const normalized = source.replace(/\s+/g, ' ').trim()
  const entry = Object.hasOwn(catalog, normalized) ? (catalog as Record<string, string[]>)[normalized] : undefined
  return (entry ? entry[read() === 'es' ? 0 : 1] : source).replace(/\{(\w+)\}/g, (whole, key) =>
    Object.hasOwn(values, key) ? String(values[key]) : whole,
  )
}
export function formatDate(value: string, withTime = false) {
  return new Intl.DateTimeFormat(read(), {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' as const } : {}),
  }).format(new Date(value))
}
