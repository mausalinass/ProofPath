import { t } from '../src/i18n'
import { test, expect } from '@playwright/test'

test('GitHub evidence, requirement confirmation and deterministic matching compose end to end', async ({ page, request }, testInfo) => {
  test.setTimeout(180000)
  const browserErrors:string[]=[]
  page.on('pageerror',error=>browserErrors.push(error.message))
  const email = `sprint3-5-${Date.now()}@example.test`
  await page.goto('/signup')
  await page.getByLabel(t('First name')).fill('Ada')
  await page.getByLabel(t('Email'), { exact: true }).fill(email)
  await page.getByLabel(t('Password'), { exact: true }).fill('Browser-only.P4ssword!')
  await page.getByLabel(t('Confirm password'), { exact: true }).fill('Browser-only.P4ssword!'); await page.getByLabel(t('I have read and accept the')).check()
  await page.getByRole('button', { name: t('Create account') }).click()
  await expect(page.getByRole('heading', { name: t('Tu evidencia empieza contigo.') })).toBeVisible()

  const seeded = await request.post('http://localhost:5002/fixtures/sprints-3-5', { data: { email } })
  expect(seeded.ok()).toBeTruthy()

  await page.goto('/onboarding/github')
  await expect(page.getByRole('heading', { name: t('Lo que construiste cuenta.'), exact: true, level: 1 })).toBeVisible()
  await expect(page.getByText('proofpath-fixture/evidence-api', { exact: true }).first()).toBeVisible()
  await expect(page.getByText(t('Implemented an ASP.NET Core API with authenticated endpoints.'))).toBeVisible()
  await expect(page.getByText(/01234567 · src\/Program.cs/)).toBeVisible()

  await page.goto('/jobs')
  await page.getByRole('button', { name: /Backend Engineer/ }).click()
  await expect(page.getByRole('heading', { name: t('Technical skills') })).toBeVisible()
  await page.getByRole('combobox', { name: t('Importance'), exact: true }).selectOption('High')
  await expect(page.getByRole('button', { name: t('Confirm requirement set') })).toBeDisabled()
  await page.getByRole('button', { name: t('Save review') }).click()
  await expect(page.getByLabel(t('I reviewed the source wording, alternatives, exclusions, and unresolved skills.'))).toBeEnabled()
  await page.getByLabel(t('I reviewed the source wording, alternatives, exclusions, and unresolved skills.')).check()
  await page.getByRole('button', { name: t('Confirm requirement set') }).click()
  await page.getByText(t('Inspect confirmed requirements'), { exact: true }).click()
  await expect(page.getByText(t('This requirement set is confirmed and immutable. Edit the job description to create a new version.'))).toBeVisible()

  await page.getByRole('button', { name: t('Calculate match') }).click()
  await expect(page.getByRole('heading', { name: t('Candidate fit') })).toBeVisible()
  await expect(page.getByText(t('100%'), { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: t('Requirement trace') })).toBeVisible()
  await page.locator('details.match-requirement summary').filter({ hasText: 'C# is required' }).click()
  await expect(page.getByText(/src\/Program.cs · Fuerte/)).toBeVisible()
  await expect(page.locator('.match-history')).toBeVisible()
  await expect(page.getByRole('heading', { name: t('Next best actions') })).toBeVisible()
  await expect(page.getByRole('listitem').getByText(t('Keep your strongest evidence current'))).toBeVisible()
  const tracking = page.locator('.tracking-panel')
  await tracking.getByLabel(t('Status')).selectOption('Applied')
  await tracking.getByLabel(t('Application notes')).fill('Follow up with the recruiter on Friday.')
  await tracking.getByRole('button', { name: t('Save tracking') }).click()
  await expect(tracking.getByText(t('Application tracking saved.'))).toBeVisible()
  await page.getByLabel(t('Status')+': '+t('Keep your strongest evidence current')).selectOption('Completed')
  await page.getByRole('button', { name: t('Rescan evidence') }).click()
  await expect(page.locator('.match-history')).toBeVisible()
  await expect(page.getByRole('heading', { name: t('Score history') })).toBeVisible()
  await page.goto('/history')
  const snapshotResponse=page.waitForResponse(response=>/\/matches\/[0-9a-f-]{36}$/.test(new URL(response.url()).pathname))
  await page.getByRole('link',{name:t('Ver detalle ↗')}).first().click()
  expect((await snapshotResponse).ok()).toBeTruthy()
  await expect(page).toHaveURL(/match=[0-9a-f-]{36}/)
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => window.scrollTo(0, 0))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    if (width === 1440 || width === 390) await page.screenshot({ path: testInfo.outputPath(`match-result-${width}.png`), fullPage: true })
  }
  // Real local API fixture; verify the approved compositions in both languages and sizes.
  const matchUrl=new URL(page.url()); const jobId=matchUrl.searchParams.get('job')!
  const screens=[['landing','/'],['login','/login'],['signup','/signup'],['forgot','/forgot-password'],['reset','/reset-password'],['verify','/verify-email'],['home','/home'],['opportunities','/jobs'],['add','/jobs?new=1'],['match',matchUrl.pathname+matchUrl.search],['sources','/sources'],['resume','/onboarding/resume'],['github','/onboarding/github'],['profile','/profile'],['history','/history'],['settings','/settings'],['privacy','/privacy']]
  expect(jobId).toBeTruthy()
  for(const language of ['es','en']) {
    await page.evaluate(language=>localStorage.setItem('progress.language',language),language)
    for(const width of [1440,768,390,320]) {
      await page.setViewportSize({width,height:1000})
      for(const [name,route] of screens) {
        await page.goto(route)
        await expect(page.locator('h1')).toBeVisible()
        await expect(page.locator('html')).toHaveAttribute('lang',language)
        await page.evaluate(()=>document.fonts.ready)
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),language+':'+width+':'+name).toBeTruthy()
        for(const selector of ['.auth-layout','.approved-home-grid','.approved-add-grid','.approved-match-grid','.sources-grid','.approved-resume-grid','.approved-github-grid','.approved-profile-grid','.approved-settings-grid']) {
          const grid=page.locator(selector)
          if(await grid.count()) {
            const columns=await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)
            expect(columns,language+':'+width+':'+name+':'+selector).toBe(width>(selector==='.auth-layout'?900:760)?2:1)
          }
        }
        if(width===1440||width===390) await page.screenshot({path:testInfo.outputPath('screen-'+name+'-'+language+'-'+width+'.png'),fullPage:true,animations:'disabled'})
      }
    }
  }

  expect(browserErrors).toEqual([])
})
