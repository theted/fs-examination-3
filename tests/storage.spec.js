import { test } from '@playwright/test'
import { expect, openApp, openDesktop, trackErrors } from './helpers.js'

test('the desktop works when the browser blocks localStorage', async ({
  page
}) => {
  const errors = trackErrors(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Access is denied', 'SecurityError')
      }
    })
  })
  await page.goto('/')

  await expect(page.locator('about-app')).toHaveCount(1)
  await openApp(page, 'notes')
  await expect(page.locator('notes-app')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('damaged saved data does not stop the desktop', async ({ page }) => {
  const errors = trackErrors(page)
  await openDesktop(page, {
    'notes-app': [{ x: 40, y: 40 }],
    'memory-app': '{"x": 700,',
    notes: { not: 'a list' },
    messages: '"nor this"'
  })

  await expect(page.locator('app-icons #link-memory')).toBeVisible()
  await expect(page.locator('notes-app .title h3')).toHaveText('Notes')
  expect(errors).toEqual([])
})
