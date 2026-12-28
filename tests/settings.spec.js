import { test } from '@playwright/test'
import { expect, openDesktop, windowState } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await openDesktop(page, { 'settings-app': { x: 40, y: 40 } })
})

test('picking a background changes the desktop and is remembered', async ({
  page
}) => {
  const settings = page.locator('settings-app')
  await expect(settings.locator('#backgrounds')).toBeVisible()

  await settings.locator('#backgrounds img').nth(3).click()
  await expect(page.locator('body')).toHaveCSS(
    'background-image',
    /\/image\/backgrounds\/3\.jpg/
  )

  await page.reload()
  await expect(page.locator('body')).toHaveCSS(
    'background-image',
    /\/image\/backgrounds\/3\.jpg/
  )
})

test('picking a mat takes the photo away and is remembered', async ({
  page
}) => {
  await openDesktop(page, {
    'settings-app': { x: 40, y: 40 },
    'settings-background': '/image/backgrounds/3.jpg'
  })
  const settings = page.locator('settings-app')
  const blue = settings.getByRole('button', { name: 'Blue' })
  await expect(blue).toHaveAttribute('aria-pressed', 'false')
  await blue.click()
  await expect(blue).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('body')).toHaveCSS('background-image', 'none')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-mat', 'mat-blue')
  await expect(page.locator('body')).toHaveCSS('background-image', 'none')
})

// themes are custom properties inherited into each window's shadow DOM, so
// they work in every browser (they used :host-context(), Chromium only)
test('picking a theme restyles the windows and is remembered', async ({
  page
}) => {
  const settings = page.locator('settings-app')
  const paper = settings.locator('.sheet')
  await expect(paper).toHaveCSS('background-color', 'rgb(253, 254, 253)')

  await settings.locator('#tabs [role="tab"]', { hasText: 'Theme' }).click()
  const dark = settings.locator('#themes button', { hasText: 'Dark' })
  await dark.click()
  await expect(paper).toHaveCSS('background-color', 'rgb(34, 41, 45)')
  await expect(dark).toHaveAttribute('aria-pressed', 'true')

  await page.reload()
  await expect(paper).toHaveCSS('background-color', 'rgb(34, 41, 45)')
})

test('auto-hide is remembered and the dock shows on hover', async ({
  page
}) => {
  const settings = page.locator('settings-app')
  const dock = page.locator('app-icons')
  await settings.locator('#tabs [role="tab"]', { hasText: 'Options' }).click()
  await settings.locator('input[name="autoHide"]').check()
  await expect(dock).toHaveCSS('opacity', '0')

  await page.reload()
  await expect(dock).toHaveCSS('opacity', '0')
  await page
    .locator('settings-app #tabs [role="tab"]', { hasText: 'Options' })
    .click()
  await expect(
    page.locator('settings-app input[name="autoHide"]')
  ).toBeChecked()

  // point at the bottom edge of the screen, where the dock is hiding
  const { width, height } = page.viewportSize()
  await page.mouse.move(width / 2, height - 4)
  await expect(dock).toHaveCSS('opacity', '1')
})

test('windows take the room of a dock that hides, right away', async ({
  page
}) => {
  await openDesktop(page, {
    'settings-app': [{ x: 40, y: 40, snap: 'left' }]
  })
  const settings = page.locator('settings-app')
  await settings.locator('#tabs [role="tab"]', { hasText: 'Options' }).click()
  const autoHide = settings.locator('input[name="autoHide"]')
  const { height } = await windowState(settings)

  await autoHide.check()
  expect((await windowState(settings)).height).toBeGreaterThan(height)
  await autoHide.uncheck()
  expect((await windowState(settings)).height).toBe(height)
})
