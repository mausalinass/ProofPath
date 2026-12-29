import { t } from '../../i18n'
import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ErrorNotice, Loading } from '../../components/Feedback'
import { jobs } from '../../api/jobs'
import type { JobReview, JobSummary, RequirementDraft, RequirementDraftSet, SkillOption } from '../../api/jobs'

const categories = ['TechnicalSkill', 'Experience', 'EducationCredential', 'Behavioral', 'Contextual'] as const
const levels = ['Required', 'Preferred', 'Unspecified'] as const
const importance = ['Critical', 'High', 'Medium', 'Low'] as const
const groupTypes = ['None', 'AnyOf', 'AllOf'] as const
const labels: Record<string, string> = {
  TechnicalSkill: 'Technical skills',
  Experience: 'Experience',
  EducationCredential: 'Education & credentials',
  Behavioral: 'Behavioral evidence',
  Contextual: 'Context only',
}

/** Loads the extracted requirements of a job for review. */
export function RequirementReview({ job, refresh }: { job: JobSummary; refresh: () => void }) {
  const review = useQuery({
    queryKey: ['job-review', job.id, job.descriptionVersion],
    queryFn: () => jobs.review(job.id),
  })
  if (review.isPending) return <Loading message={t('Loading extracted requirements…')} />
  if (review.isError) return <ErrorNotice message={review.error.message} retry={() => void review.refetch()} />
  return (
    <ReviewEditor
      key={review.data.revision + '-' + review.data.confirmedAt}
      review={review.data}
      onChanged={() => {
        void review.refetch()
        refresh()
      }}
    />
  )
}

/** Lets the user correct, save and confirm the extracted requirements. */
export function ReviewEditor({ review, onChanged }: { review: JobReview; onChanged?: () => void }) {
  const [draft, setDraft] = useState<RequirementDraftSet>(review.draft)
  const [acknowledged, setAcknowledged] = useState(false)
  const [dirty, setDirty] = useState(false)
  const skills = useQuery({ queryKey: ['job-skills'], queryFn: jobs.skills })
  const locked = Boolean(review.confirmedAt)
  const save = useMutation({
    mutationFn: () => jobs.saveReview(review.jobId, review.revision, draft),
    onSuccess: () => {
      setDirty(false)
      setAcknowledged(false)
      onChanged?.()
    },
  })
  const confirm = useMutation({
    mutationFn: () => jobs.confirm(review.jobId, review.revision),
    onSuccess: () => onChanged?.(),
  })
  const grouped = useMemo(
    () =>
      categories
        .map((category) => ({
          category,
          items: draft.requirements
            .map((item, index) => ({ item, index }))
            .filter((entry) => entry.item.category === category),
        }))
        .filter((group) => group.items.length),
    [draft],
  )
  /** Replaces one requirement in the draft. */
  function change(index: number, value: RequirementDraft) {
    setDraft({ requirements: draft.requirements.map((item, itemIndex) => (itemIndex === index ? value : item)) })
    setAcknowledged(false)
    setDirty(true)
  }
  return (
    <section className="card requirement-review">
      <div className="row-between">
        <div>
          <h2>
            {t('Version')} {review.descriptionVersion}
          </h2>
        </div>
        <span className="badge">{review.confirmedAt ? t('Confirmed set') : t('Review required')}</span>
      </div>
      {review.machine.source.warnings.map((warning) => (
        <p className="notice" key={warning}>
          {warning}
        </p>
      ))}
      {locked && (
        <p className="notice success" role="status">
          {t('This requirement set is confirmed and immutable. Edit the job description to create a new version.')}
        </p>
      )}
      {!locked && (
        <p className="hint">
          {t(
            'Required/preferred and importance are separate. “Any of” records alternatives; “all of” records combined requirements. Excluded and unresolved items remain auditable and do not score.',
          )}
        </p>
      )}
      {grouped.map((group) => (
        <section className="requirement-group" key={group.category}>
          <h3>{t(labels[group.category])}</h3>
          {group.category === 'Behavioral' && (
            <p className="hint">{t('Visible for review, but behavioral scoring is disabled.')}</p>
          )}
          {group.category === 'Contextual' && (
            <p className="hint">{t('Context is retained without treating it as a candidate requirement.')}</p>
          )}
          {group.items.map(({ item, index }) => (
            <RequirementRow
              key={item.key}
              item={item}
              index={index}
              skills={skills.data ?? []}
              locked={locked}
              change={change}
            />
          ))}
        </section>
      ))}
      {!locked && (
        <>
          {dirty && <p className="notice">{t('Guarda los cambios antes de confirmar los requisitos.')}</p>}
          <label className="review-ack">
            <input
              type="checkbox"
              name="requirementReviewAcknowledged"
              autoComplete="off"
              disabled={dirty || save.isPending || confirm.isPending}
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            {t('I reviewed the source wording, alternatives, exclusions, and unresolved skills.')}
          </label>
          <div className="actions">
            <button className="secondary" onClick={() => save.mutate()} disabled={save.isPending || confirm.isPending}>
              {save.isPending ? t('Saving…') : t('Save review')}
            </button>
            <button
              onClick={() => confirm.mutate()}
              disabled={dirty || !acknowledged || confirm.isPending || save.isPending}
            >
              {confirm.isPending ? t('Confirming…') : t('Confirm requirement set')}
            </button>
          </div>
        </>
      )}
      {(save.isError || confirm.isError) && <ErrorNotice message={(save.error ?? confirm.error)!.message} />}
    </section>
  )
}

/** Editable fields of one requirement with its source quote. */
function RequirementRow({
  item,
  index,
  skills,
  locked,
  change,
}: {
  item: RequirementDraft
  index: number
  skills: SkillOption[]
  locked: boolean
  change: (index: number, item: RequirementDraft) => void
}) {
  const update = (values: Partial<RequirementDraft>) => change(index, { ...item, ...values })
  const unresolved = item.category === 'TechnicalSkill' && !item.skillId
  return (
    <article className={'requirement-row ' + (item.state === 'Excluded' ? 'excluded' : '')}>
      <div className="row-between">
        <strong>{item.originalWording}</strong>
        <span className={'normalization ' + (unresolved ? 'unresolved' : '')}>
          {unresolved ? t('Unresolved · not evaluated') : t(item.normalizationStatus)}
        </span>
      </div>
      <blockquote>
        “{item.quote}” <cite>{item.sourceBlockId}</cite>
      </blockquote>
      <div className="requirement-controls">
        <label>
          {t('Level')}
          <select
            name={`requirementLevel-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.level}
            onChange={(e) => update({ level: e.target.value as RequirementDraft['level'] })}
          >
            {levels.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Importance')}
          <select
            name={`requirementImportance-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.importance}
            onChange={(e) => update({ importance: e.target.value as RequirementDraft['importance'] })}
          >
            {importance.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('State')}
          <select
            name={`requirementState-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.state}
            onChange={(e) => update({ state: e.target.value as RequirementDraft['state'] })}
          >
            <option value="Extracted">{t('Extracted')}</option>
            <option value="Excluded">{t('Excluded')}</option>
          </select>
        </label>
      </div>
      {item.category === 'TechnicalSkill' && (
        <label>
          {t('Canonical skill')}
          <select
            name={`requirementSkill-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.skillId ?? ''}
            onChange={(e) =>
              update({
                skillId: e.target.value || null,
                normalizationStatus: e.target.value ? 'UserConfirmed' : 'Unresolved',
              })
            }
          >
            <option value="">{t('Unresolved / not evaluated')}</option>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.displayName}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="requirement-controls group-controls">
        <label>
          {t('Relationship')}
          <select
            name={`requirementRelationship-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.groupType}
            onChange={(e) =>
              update({
                groupType: e.target.value as RequirementDraft['groupType'],
                groupKey: e.target.value === 'None' ? null : item.groupKey || 'group-' + (index + 1),
              })
            }
          >
            {groupTypes.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        {item.groupType !== 'None' && (
          <label>
            {t('Group key')}
            <input
              name={`requirementGroup-${index}`}
              autoComplete="off"
              disabled={locked}
              value={item.groupKey ?? ''}
              onChange={(e) => update({ groupKey: e.target.value })}
            />
          </label>
        )}
      </div>
      {item.qualifiers.length > 0 && (
        <p className="qualifiers">
          {t('Qualifiers:')} {item.qualifiers.join(' · ')}
        </p>
      )}
    </article>
  )
}
