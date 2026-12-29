import { t } from '../i18n'
import { useMutation } from '@tanstack/react-query'
import { api } from '../api/client'
import { ErrorNotice } from './Feedback'

/** Button that asks for a new verification email, without revealing whether the account exists. */
export function ResendVerification({ email }: { email: string }) {
  const resend = useMutation({ mutationFn: () => api.resendVerification(email) })
  if (resend.isSuccess)
    return (
      <p className="hint" role="status">
        {t('If that account still needs verification, a new link has been sent.')}
      </p>
    )
  return (
    <>
      {resend.isError && <ErrorNotice message={resend.error.message} />}
      <button type="button" className="secondary" disabled={resend.isPending} onClick={() => resend.mutate()}>
        {resend.isPending ? t('Please wait…') : t('Send the verification email again')}
      </button>
    </>
  )
}
