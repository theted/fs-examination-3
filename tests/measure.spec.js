import { test } from '@playwright/test'
import {
  expect,
  mouseDrag,
  openApp,
  openDesktop,
  savedPosition,
  trackErrors,
  windowState
} from './helpers.js'

const ruler = (page) => page.locator('desk-measure .tool')
const end = (page, name) => ruler(page).locator(`[name="${name}"]`)
const reading = (page) => ruler(page).locator('.reading p')

/** Middle of one of the ends */
const at = async (page, name) => {
  const { x, y, width, height } = await end(page, name).boundingBox()
  return { x: x + width / 2, y: y + height / 2 }
}

test('the dock takes the ruler out and puts it away', async ({ page }) => {
  const errors = trackErrors(page)
  await openDesktop(page)
  const link = page.locator('app-icons #link-measure')
  await expect(ruler(page)).toBeHidden()
  await expect(link).toHaveAttribute('aria-pressed', 'false')

  await openApp(page, 'measure')
  await expect(ruler(page)).toBeVisible()
  await expect(link).toHaveAttribute('aria-pressed', 'true')
  await expect(end(page, 'to')).toBeFocused()
  await expect(reading(page)).toHaveText('8.0 squares 400 px at 30°')

  // still out after a reload, and put away for good with Escape
  await page.reload()
  await expect(ruler(page)).toBeVisible()
  await end(page, 'from').press('Escape')
  await expect(ruler(page)).toBeHidden()
  await expect(link).toBeFocused()
  await page.reload()
  await expect(ruler(page)).toBeHidden()

  await openApp(page, 'measure')
  await ruler(page).locator('.away').click()
  await expect(ruler(page)).toBeHidden()
  expect(errors).toEqual([])
})

test('its ends are pulled to the edges of a window', async ({ page }) => {
  await openDesktop(page, {
    'notes-app': { x: 713, y: 217 },
    measure: { out: true, from: [300, 600], to: [500, 600] }
  })
  const { x, y, width, height } = await windowState(page.locator('notes-app'))

  await mouseDrag(page, await at(page, 'from'), { x: x + 4, y: y - 5 })
  await mouseDrag(page, await at(page, 'to'), {
    x: x + width - 3,
    y: y + 4
  })
  await expect(reading(page)).toHaveText('8.0 squares 400 px at 0°')

  // down the side, across the angle of the corner
  await mouseDrag(page, await at(page, 'to'), {
    x: x - 5,
    y: y + height + 5
  })
  await expect(reading(page)).toContainText(`${height} px at 90°`)
  expect(await savedPosition(page, 'measure')).toEqual({
    out: true,
    from: [x, y],
    to: [x, y + height]
  })
})

test('it can be moved and turned with the keyboard', async ({ page }) => {
  await openDesktop(page, {
    measure: { out: true, from: [300, 600], to: [500, 600] }
  })
  await end(page, 'to').press('ArrowRight')
  await end(page, 'to').press('Shift+ArrowRight')
  await expect(reading(page)).toHaveText('4.2 squares 211 px at 0°')

  const strip = ruler(page).locator('.strip')
  await strip.press('r')
  await strip.press('r')
  await expect(reading(page)).toHaveText('4.2 squares 211 px at 30°')
  await strip.press('Shift+R')
  await strip.press('Shift+ArrowDown')
  await expect(reading(page)).toHaveText('4.2 squares 211 px at 15°')

  const { from } = await savedPosition(page, 'measure')
  expect(from).toEqual([300, 610])
})

test('the ruler keeps its length at the edge of the page', async ({ page }) => {
  await openDesktop(page, {
    measure: { out: true, from: [300, 600], to: [500, 600] }
  })
  await mouseDrag(page, { x: 400, y: 620 }, { x: 10, y: 620 })
  await expect(reading(page)).toContainText('200 px')
  expect(await savedPosition(page, 'measure')).toMatchObject({
    from: [0, 600],
    to: [200, 600]
  })
})

test('everything around the ruler can still be clicked', async ({ page }) => {
  await openDesktop(page, {
    'notes-app': { x: 400, y: 300 },
    measure: { out: true, from: [380, 560], to: [860, 560] }
  })
  await page.locator('notes-app [name="new"]').click()
  await expect(page.locator('notes-app [name="title"]')).toBeFocused()

  // dragging the ruler leaves the window under it alone
  const before = await windowState(page.locator('notes-app'))
  await mouseDrag(page, { x: 600, y: 580 }, { x: 650, y: 480 })
  expect((await savedPosition(page, 'measure')).from).toEqual([430, 460])
  expect(await windowState(page.locator('notes-app'))).toEqual(before)
})

test('a ruler that was saved wrong lies where it lay the first time', async ({
  page
}) => {
  const errors = trackErrors(page)
  for (const measure of [
    { out: true, from: [1e12, 0], to: [10, 10] },
    { out: true, from: 'left', to: [1, 2, 3] }
  ]) {
    await openDesktop(page, { measure })
    await expect(reading(page)).toHaveText('8.0 squares 400 px at 30°')
  }
  await openDesktop(page, { measure: 'null' })
  await expect(ruler(page)).toBeHidden()
  expect(errors).toEqual([])
})
