import { t } from './index'
/** Only call on system-generated explanation/recommendation fields, never source quotes. */
export function systemText(source: string) {
  const templates: [RegExp, string][] = [
    [/^GitHub reports (.+) in the repository snapshot\.$/s, 'GitHub reports {requirement} in the repository snapshot.'],
    [/^README claims (.+) as project context\.$/s, 'README claims {requirement} as project context.'],
    [/^Improve evidence for (.+)$/s, 'Improve evidence for {requirement}'],
    [
      /^Build or extend a focused project that uses (.+), then capture implementation and test evidence\.$/s,
      'Build or extend a focused project that uses {requirement}, then capture implementation and test evidence.',
    ],
    [
      /^Strengthen (.+) with tests, usage examples, and a concise explanation of the implementation\.$/s,
      'Strengthen {requirement} with tests, usage examples, and a concise explanation of the implementation.',
    ],
    [
      /^Document a concrete experience demonstrating (.+), including scope, responsibility, and outcome\.$/s,
      'Document a concrete experience demonstrating {requirement}, including scope, responsibility, and outcome.',
    ],
    [
      /^Verify the credential requirement for (.+) and record an equivalent or in-progress qualification\.$/s,
      'Verify the credential requirement for {requirement} and record an equivalent or in-progress qualification.',
    ],
    [
      /^Review and verify the available evidence for (.+) before relying on this match\.$/s,
      'Review and verify the available evidence for {requirement} before relying on this match.',
    ],
  ]
  for (const [pattern, key] of templates) {
    const match = source.match(pattern)
    if (match) return t(key, { requirement: match[1] })
  }
  const numeric: [RegExp, string][] = [
    [
      /^([\d.]+) confirmed professional years against ([\d.]+) required\.$/,
      '{observed} confirmed professional years against {required} required.',
    ],
    [
      /^Observed professional seniority tier (\d+) against tier (\d+)\.$/,
      'Observed professional seniority tier {observed} against tier {required}.',
    ],
    [
      /^Matched (\d+) of (\d+) responsibility terms in confirmed experience\.$/,
      'Matched {observed} of {required} responsibility terms in confirmed experience.',
    ],
  ]
  for (const [pattern, key] of numeric) {
    const match = source.match(pattern)
    if (match) return t(key, { observed: match[1], required: match[2] })
  }
  return t(source)
}
