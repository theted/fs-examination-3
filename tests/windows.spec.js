import { test } from '@playwright/test'
import {
  center,
  expect,
  mouseDrag,
  openApp,
  openDesktop,
  savedPosition,
  windowState
} from './helpers.js'

test.beforeEach(async ({ page }) => {
  await openDesktop(page, {
    'memory-app': { x: 40, y: 40 },
    'notes-app': { x: 800, y: 60 }
  })
})

test('dragging the title bar moves the window and saves its position', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  const before = await windowState(notes)
  const from = await center(notes.locator('.title'))

  await mouseDrag(page, from, { x: from.x - 300, y: from.y + 200 })

  expect(await windowState(notes)).toMatchObject({
    x: before.x - 300,
    y: before.y + 200
  })
  expect(await savedPosition(page, 'notes-app')).toEqual([
    { x: before.x - 300, y: before.y + 200 }
  ])
})

test('a fast drag keeps hold of the window', async ({ page }) => {
  const notes = page.locator('notes-app')
  const before = await windowState(notes)
  const from = await center(notes.locator('.title'))

  // two big jumps: the pointer is off the window between events
  await mouseDrag(page, from, { x: from.x - 500, y: from.y + 400 }, 2)

  expect(await windowState(notes)).toMatchObject({
    x: before.x - 500,
    y: before.y + 400
  })
})

test('a held window lights up where it is gripped', async ({ page }) => {
  const notes = page.locator('notes-app')
  const from = await center(notes.locator('.title'))
  const box = await notes.boundingBox()

  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await expect(notes).toHaveClass(/held/)
  const grip = await notes.evaluate((el) => [
    el.style.getPropertyValue('--grip-x'),
    el.style.getPropertyValue('--grip-y')
  ])
  expect(grip).toEqual([
    `${Math.round(from.x - box.x)}px`,
    `${Math.round(from.y - box.y)}px`
  ])

  await page.mouse.up()
  await expect(notes).not.toHaveClass(/held/)
})

test('dragging window content does not move the window', async ({ page }) => {
  const memory = page.locator('memory-app')
  const before = await windowState(memory)
  const from = await center(memory.locator('.score-elem'))

  await mouseDrag(page, from, { x: from.x + 200, y: from.y + 100 })

  expect(await windowState(memory)).toMatchObject({ x: before.x, y: before.y })
})

test('clicking a window raises it above the others', async ({ page }) => {
  const memory = page.locator('memory-app')
  const notes = page.locator('notes-app')
  // notes was opened last, so it starts on top
  expect((await windowState(notes)).z).toBeGreaterThan(
    (await windowState(memory)).z
  )

  await memory.locator('.title').click()

  expect((await windowState(memory)).z).toBeGreaterThan(
    (await windowState(notes)).z
  )
  await expect(memory).toHaveClass(/focused/)
  await expect(notes).not.toHaveClass(/focused/)
})

test('a window cannot be dragged above the top edge', async ({ page }) => {
  const notes = page.locator('notes-app')
  const from = await center(notes.locator('.title'))

  await mouseDrag(page, from, { x: from.x, y: 0 })

  expect((await windowState(notes)).y).toBe(0)
})

test('a window saved off screen is pulled back into view', async ({ page }) => {
  await openDesktop(page, { 'notes-app': { x: 5000, y: 5000 } })

  const { x, y } = await windowState(page.locator('notes-app'))
  const viewport = page.viewportSize()
  expect(x).toBeLessThanOrEqual(viewport.width - 140)
  expect(y).toBeLessThanOrEqual(viewport.height - 40)
})

test('closing one window keeps the saved position of its siblings', async ({
  page
}) => {
  await openDesktop(page, {
    'memory-app': [
      { x: 40, y: 40 },
      { x: 500, y: 300 }
    ]
  })
  const memories = page.locator('memory-app')
  await expect(memories).toHaveCount(2)

  await memories.first().locator('.close').click()
  await expect(memories).toHaveCount(1)
  expect(await savedPosition(page, 'memory-app')).toEqual([{ x: 500, y: 300 }])

  await page.reload()
  await expect(memories).toHaveCount(1)
  expect(await windowState(memories)).toMatchObject({ x: 500, y: 300 })
})

test('closing the last window forgets the app position', async ({ page }) => {
  await page.locator('notes-app .close').click()
  await expect(page.locator('notes-app')).toHaveCount(0)
  expect(await savedPosition(page, 'notes-app')).toBeNull()
})

/** How much of a window is outside the browser window, in px */
const outside = async (page, locator) => {
  const { x, y, width, height } = await windowState(locator)
  const viewport = page.viewportSize()
  return Math.max(
    -x,
    -y,
    x + width - viewport.width,
    y + height - viewport.height
  )
}

for (const [device, size] of [
  ['phone', { width: 390, height: 844 }],
  ['laptop', { width: 1280, height: 720 }]
]) {
  test(`new windows open in full view on a ${device}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openDesktop(page)

    for (const app of ['notes', 'about', 'notes', 'notes', 'notes'])
      await openApp(page, app)

    for (const win of await page.locator('notes-app, about-app').all())
      expect(await outside(page, win)).toBeLessThanOrEqual(0)
  })
}

test('windows stay in reach when the browser window shrinks', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  const before = await windowState(notes)

  await page.setViewportSize({ width: 700, height: 500 })
  await expect
    .poll(async () => (await windowState(notes)).x)
    .toBeLessThanOrEqual(700 - 140)

  // and go back where they were when there is room again
  await page.setViewportSize({ width: 1440, height: 1200 })
  await expect.poll(async () => (await windowState(notes)).x).toBe(before.x)
  expect(await savedPosition(page, 'notes-app')).toEqual([{ x: 800, y: 60 }])
})

test('keyboard focus in a covered window brings it to the front', async ({
  page
}) => {
  await openDesktop(page, {
    'memory-app': { x: 40, y: 40 },
    'notes-app': { x: 60, y: 60 }
  })
  const memory = page.locator('memory-app')
  const notes = page.locator('notes-app')
  await expect(notes).toHaveClass(/focused/)

  await memory.locator('.close').focus()

  await expect(memory).toHaveClass(/focused/)
  expect((await windowState(memory)).z).toBeGreaterThan(
    (await windowState(notes)).z
  )
})

test('closing a window hands over to the one below', async ({ page }) => {
  const memory = page.locator('memory-app')
  const notes = page.locator('notes-app')

  await notes.locator('.close').press('Enter')

  await expect(notes).toHaveCount(0)
  await expect(memory).toHaveClass(/focused/)
  await expect(memory).toBeFocused()
})
