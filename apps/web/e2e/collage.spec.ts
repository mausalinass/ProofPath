import {test,expect} from '@playwright/test'
test('approved route responds to scroll, fits screen sizes and honors reduced motion',async({page})=>{
 await page.goto('/')
 const path=page.locator('.journey')
 const start=Number(await path.getAttribute('data-progress'))
 await page.evaluate(()=>scrollTo(0,600))
 await expect.poll(async()=>Number(await path.getAttribute('data-progress'))).toBeGreaterThan(start)
 for(const width of [1440,768,390,320]) {await page.setViewportSize({width,height:1000});for(const route of ['/','/login','/signup']){await page.goto(route);await expect(page.locator('h1')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()}}
 await page.setViewportSize({width:1440,height:1000});await page.goto('/login')
 await expect(page.locator('.auth')).toHaveCSS('display','block')
 expect(await page.locator('.auth .form-card').evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(300)
 expect(await page.locator('.auth-art').evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(350)
 expect(await page.locator('.auth').evaluate(el=>el.querySelector('.footnote')!.getBoundingClientRect().top>=el.querySelector('.auth-layout')!.getBoundingClientRect().bottom)).toBeTruthy()
 await page.goto('/');await page.emulateMedia({reducedMotion:'reduce'});await expect(page.locator('.float.one')).toHaveCSS('animation-name','none')
 await page.keyboard.press('Tab');await expect(page.locator('.skip-link')).toBeFocused()
})
