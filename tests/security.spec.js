import { test } from '@playwright/test'
import { expect, openDesktop, trackErrors } from './helpers.js'

test('the page only runs and loads what the site itself serves', async ({
  page
}) => {
  const errors = trackErrors(page)
  await openDesktop(page)

  const blocked = await page.evaluate(async () => {
    const violations = []
    document.addEventListener('securitypolicyviolation', (event) =>
      violations.push(event.effectiveDirective)
    )
    const script = document.createElement('script')
    script.textContent = 'window.injected = true'
    document.body.append(script)
    const image = document.createElement('img')
    image.src = 'https://example.invalid/pixel.png'
    document.body.append(image)
    await new Promise((resolve) => setTimeout(resolve, 200))
    return { violations, injected: window.injected }
  })

  expect(blocked.injected).toBeUndefined()
  expect(blocked.violations.some((v) => v.startsWith('script-src'))).toBe(true)
  expect(blocked.violations).toContain('img-src')
  expect(errors).toEqual([])
})

test('a background saved with a full URL loads from this site', async ({
  page
}) => {
  await openDesktop(page, {
    'settings-background':
      'http://old-host.invalid:4000/image/backgrounds/3.jpg'
  })

  const image = await page
    .locator('body')
    .evaluate((el) => getComputedStyle(el).backgroundImage)
  expect(image).toBe(
    `url("${new URL('/image/backgrounds/3.jpg', page.url())}")`
  )
})
