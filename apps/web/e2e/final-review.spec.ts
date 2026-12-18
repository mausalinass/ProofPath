import { test, expect } from '@playwright/test'

test('authenticated screens fit mobile and desktop in both languages with safe OAuth recovery', async ({ page, request }, testInfo) => {
  test.setTimeout(240000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const email = `final-review-${Date.now()}@example.test`
  await page.goto('/signup')
  await page.getByLabel('Nombre', { exact: true }).fill('Synthetic')
  await page.getByLabel('Correo electrónico', { exact: true }).fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic-only.P4ssword!')
  await page.getByLabel('Confirmar contraseña', { exact: true }).fill('Synthetic-only.P4ssword!')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click()
  await page.waitForURL('**/sources')
  expect((await request.post('http://localhost:5002/fixtures/sprints-3-5', { data: { email } })).ok()).toBeTruthy()
  for (const language of ['es', 'en']) {
    await page.goto('/settings')
    await page.locator('select[name="language"]').selectOption(language)
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 950 })
      for (const route of ['/home', '/jobs', '/sources', '/profile', '/history', '/settings', '/onboarding/resume', '/onboarding/github', '/privacy']) {
        await page.goto(route)
        await expect(page.locator('main h1')).toBeVisible()
        await expect(page.getByRole('status').filter({ hasText: /Cargando|Loading|Comprobando|Checking/ })).toHaveCount(0)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${language} ${width} ${route}`).toBeTruthy()
      }
    }
    await page.goto('/onboarding/github?github_error=GITHUB_INSTALLATION_ALREADY_LINKED&error_description=do-not-reflect')
    await expect(page.getByRole('alert')).toContainText(language === 'es' ? 'Cambia a tu propia cuenta' : 'Switch to your own GitHub account')
    await expect(page.getByText('do-not-reflect', { exact: true })).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath(`oauth-recovery-${language}.png`), fullPage: true, animations: 'disabled' })
    await page.goto('/onboarding/github?github_error=GITHUB_STATE_INVALID')
    await expect(page.getByRole('alert')).toContainText(language === 'es' ? 'caducó' : 'expired')
  }
  expect(errors).toEqual([])
})
