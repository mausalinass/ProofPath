import type { JobInput } from '../../api/jobs'

export function cleaned(value: JobInput): JobInput {
  return {
    ...value,
    company: value.company?.trim() || null,
    title: value.title?.trim() || null,
    sourceUrl: value.sourceUrl?.trim() || null,
  }
}
