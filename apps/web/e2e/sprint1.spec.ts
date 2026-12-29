import { t } from '../src/i18n'
import { test, expect } from '@playwright/test'
test('candidate can sign up, edit profile, return after logout, and delete their account', async ({ page }) => {
  const email = `sprint1-${Date.now()}@example.test`; const password = 'Browser-only.P4ssword!'
  await page.goto('/signup')
  await page.getByLabel(t('First name')).fill('Ada'); await page.getByLabel(t('Email'), { exact: true }).fill(email)
  await page.getByLabel(t('Password'), { exact: true }).fill(password); await page.getByLabel(t('Confirm password'), { exact: true }).fill('Browser-only.P4ssword!'); await page.getByLabel(t('I have read and accept the')).check(); await page.getByRole('button', { name: t('Create account') }).click()
  await expect(page.getByRole('heading', { name: t('Tu evidencia empieza contigo.') })).toBeVisible()
  await page.goto('/onboarding/profile')
  await page.getByLabel(t('Headline')).fill('Software engineer'); await page.getByRole('button', { name: t('Save profile') }).click()
  await expect(page.getByRole('status').filter({ hasText: t('Profile saved. Your changes are private and persistent.') })).toBeVisible()
  await page.getByLabel(t('Abrir mi perfil')).click()
  await page.getByRole('button', { name: t('Sign out') }).click()
  await page.getByLabel(t('Email'), { exact: true }).fill(email); await page.getByLabel(t('Password'), { exact: true }).fill(password)
  await page.getByRole('button', { name: t('Sign in') }).click()
  await expect(page).toHaveURL(/\/home$/)
  await page.goto('/onboarding/profile')
  await expect(page.getByLabel(t('Headline'))).toHaveValue('Software engineer')
  await page.goto('/settings')
  await page.getByRole('button', { name: t('Delete my account') }).click()
  await page.getByLabel(t('Current password')).fill(password)
  await page.getByRole('button', { name: t('Permanently delete account') }).click()
  await expect(page.getByRole('heading', { name: t('Vuelve a tu camino.') })).toBeVisible()
})
