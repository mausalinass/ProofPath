import type { JobInput } from '../../api/jobs'

/** Trims the optional job fields, turning blanks into null. */
export function cleaned(value: JobInput): JobInput {
  return {
    ...value,
    company: value.company?.trim() || null,
    title: value.title?.trim() || null,
    sourceUrl: value.sourceUrl?.trim() || null,
  }
}
