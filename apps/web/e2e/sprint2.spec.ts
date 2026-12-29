import { t } from '../src/i18n'
import { test, expect } from '@playwright/test'
// Minimal text PDF. All contents are synthetic; the test-only Worker host uses a fixture provider.
function pdf(): Buffer {
  const content = 'BT /F1 12 Tf 40 700 Td (Engineer at Acme. Built React applications.) Tj ET'
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`]
  let output = '%PDF-1.4\n'; const offsets = [0]
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(output)); output += `${index + 1} 0 obj\n${object}\nendobj\n` })
  const xref = Buffer.byteLength(output)
  output += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(output)
}
test('résumé upload, Worker extraction, correction, confirmation and account deletion', async ({ page }) => {
  await page.goto('/signup')
  await page.getByLabel(t('First name')).fill('Ada')
  await page.getByLabel(t('Email'), { exact: true }).fill(`resume-${Date.now()}@example.test`)
  await page.getByLabel(t('Password'), { exact: true }).fill('Browser-only.P4ssword!')
  await page.getByLabel(t('Confirm password'), { exact: true }).fill('Browser-only.P4ssword!'); await page.getByLabel(t('I have read and accept the')).check()
  await page.getByRole('button', { name: t('Create account') }).click()
  await expect(page.getByRole('heading', { name: t('Tu evidencia empieza contigo.') })).toBeVisible()
  await page.locator('.source-upload-details summary').click()
  await page.getByLabel(t('Résumé file')).setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('Synthetic invalid document') })
  await expect(page.getByRole('alert')).toContainText('Selecciona un PDF o DOCX')
  await expect(page.getByRole('button', { name: t('Subir y revisar currículum ↗') })).toBeDisabled()
  await page.getByLabel(t('Résumé file')).setInputFiles({ name: 'resume.pdf', mimeType: 'application/pdf', buffer: pdf() })
  await page.getByRole('button', { name: t('Subir y revisar currículum ↗') }).click()
  await expect(page).toHaveURL(/\/onboarding\/resume\?resume=/)
  await expect(page.getByLabel(t('Name / role / degree'))).toHaveValue('Engineer', { timeout: 30000 })
  await page.getByLabel(t('Name / role / degree')).fill('Software engineer')
  await expect(page.getByRole('button', { name: t('Confirm résumé facts') })).toBeDisabled()
  await page.getByRole('button', { name: t('Save corrections') }).click()
  await expect(page.getByRole('checkbox')).toBeEnabled()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: t('Confirm résumé facts') }).click()
  await expect(page.getByText(t('This résumé supplies your active facts.'))).toBeVisible()
  await page.reload()
  await expect(page.getByLabel(t('Name / role / degree'))).toHaveValue('Software engineer')
  await expect(page.getByLabel(t('Name / role / degree'))).toBeDisabled()
  await page.goto('/settings')
  await page.getByRole('button', { name: t('Delete my account') }).click()
  await page.getByLabel(t('Current password')).fill('Browser-only.P4ssword!')
  await page.getByRole('button', { name: t('Permanently delete account') }).click()
  await expect(page.getByRole('heading', { name: t('Vuelve a tu camino.') })).toBeVisible()
})
