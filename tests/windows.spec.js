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
    'notes-app': { x: 800, y: 60 },
    notes: ['Foo', 'Bar']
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

test('a held window hangs from the point where it is gripped', async ({
  page
}) => {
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

  // (all the way up would make it fill the mat)
  await mouseDrag(page, from, { x: from.x, y: 14 })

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

test('Tab reaches the open windows after a reload', async ({ page }) => {
  await openDesktop(page, {
    'memory-app': { x: 40, y: 40 },
    'notes-app': { x: 700, y: 60 }
  })
  const seen = new Set()
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    seen.add(await page.evaluate(() => document.activeElement.localName))
  }
  expect([...seen]).toEqual(expect.arrayContaining(['memory-app', 'notes-app']))
})

test('closing a window hands over to the one below', async ({ page }) => {
  const memory = page.locator('memory-app')
  const notes = page.locator('notes-app')

  await notes.locator('.close').press('Enter')

  await expect(notes).toHaveCount(0)
  await expect(memory).toHaveClass(/focused/)
  await expect(memory).toBeFocused()
})

test('a dragged window is pulled to the edge of its neighbour', async ({
  page
}) => {
  const memory = await windowState(page.locator('memory-app'))
  const notes = page.locator('notes-app')
  const before = await windowState(notes)
  const from = await center(notes.locator('.title'))
  const memoryRight = memory.x + memory.width

  // let go 5 px away from it
  await mouseDrag(page, from, {
    x: from.x - (before.x - memoryRight - 5),
    y: from.y + 120
  })

  expect((await windowState(notes)).x).toBe(memoryRight)
})

test('dragged to the left edge, a window takes the left half', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  const before = await windowState(notes)
  const from = await center(notes.locator('.title'))
  const cutLine = page.locator('desk-mat .cut')

  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(3, 600, { steps: 4 })
  await expect(cutLine).toBeVisible()
  await page.mouse.up()

  await expect(cutLine).toBeHidden()
  const half = await windowState(notes)
  expect(half.x).toBeLessThan(40)
  expect(half.width).toBeGreaterThan(650)
  expect(half.width).toBeLessThan(720)
  expect(half.height).toBeGreaterThan(1000)

  // the same after a reload, and back to where it was when put back
  await page.reload()
  expect(await windowState(notes)).toMatchObject(half)
  await notes.locator('.fill').click()
  expect(await windowState(notes)).toMatchObject({
    x: before.x,
    y: before.y,
    width: before.width,
    height: before.height
  })
})

test('a snapped window comes loose when it is dragged', async ({ page }) => {
  await openDesktop(page, {
    'notes-app': [{ x: 500, y: 300, snap: 'fill' }]
  })
  const notes = page.locator('notes-app')
  expect((await windowState(notes)).width).toBeGreaterThan(1300)

  const from = await center(notes.locator('.title'))
  await mouseDrag(page, from, { x: from.x + 40, y: from.y + 300 })

  const { x, width } = await windowState(notes)
  expect(width).toBe(400)
  // still under the pointer
  expect(x).toBeLessThan(from.x + 40)
  expect(x + width).toBeGreaterThan(from.x + 40)
})

test('double-clicking the title bar fills the mat and back', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  const before = await windowState(notes)

  await notes.locator('.title').dblclick()
  expect((await windowState(notes)).width).toBeGreaterThan(1300)

  await notes.locator('.title').dblclick()
  expect(await windowState(notes)).toMatchObject({ x: before.x, y: before.y })
})

test('pulling the folded corner resizes a window for good', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  const before = await windowState(notes)
  const from = await center(notes.locator('.fold'))

  await mouseDrag(page, from, { x: from.x + 150, y: from.y + 100 })

  const size = { width: before.width + 150, height: before.height + 100 }
  expect(await windowState(notes)).toMatchObject(size)
  await page.reload()
  expect(await windowState(notes)).toMatchObject({ x: 800, y: 60, ...size })
})

test('a window can be tucked away and taken back', async ({ page }) => {
  const notes = page.locator('notes-app')
  const tabs = page.locator('app-icons .tab')
  await notes.locator('.note').first().click()
  await notes.locator('textarea').fill('half a sentence')
  await notes.locator('.tuck').click()

  await expect(notes).toBeHidden()
  await expect(tabs).toHaveText(['Foo'])
  await expect(page.locator('memory-app')).toHaveClass(/focused/)

  await tabs.click()
  await expect(notes).toBeVisible()
  await expect(notes).toHaveClass(/focused/)
  await expect(tabs).toHaveCount(0)
  await expect(notes.locator('textarea')).toHaveValue('half a sentence')

  // tucked away is remembered
  await notes.locator('.tuck').click()
  await expect(notes).toBeHidden()
  await page.reload()
  await expect(tabs).toHaveText(['Notes'])
  await expect(notes).toBeHidden()
})

test('the title bar works with the arrow keys', async ({ page }) => {
  const notes = page.locator('notes-app')
  const title = notes.locator('.title')
  const before = await windowState(notes)

  await title.press('ArrowLeft')
  await title.press('ArrowDown')
  expect(await windowState(notes)).toMatchObject({
    x: before.x - 25,
    y: before.y + 25
  })
  await title.press('Shift+ArrowRight')
  expect((await windowState(notes)).width).toBe(before.width + 25)

  await title.press('Enter')
  expect((await windowState(notes)).width).toBeGreaterThan(1300)
  await title.press('Enter')
  expect((await windowState(notes)).width).toBe(before.width + 25)
})

test('arrow keys take a snapped window to the quarters', async ({ page }) => {
  await openDesktop(page, { 'notes-app': { x: 500, y: 300 } })
  const notes = page.locator('notes-app')
  const title = notes.locator('.title')
  const loose = await windowState(notes)

  await title.press('Enter')
  const filled = await windowState(notes)
  await title.press('ArrowLeft')
  const left = await windowState(notes)
  expect(left.width).toBeLessThan(filled.width / 2)
  expect(left.height).toBe(filled.height)

  await title.press('ArrowUp')
  const corner = await windowState(notes)
  expect(corner).toMatchObject({ x: left.x, y: left.y, width: left.width })
  expect(corner.height).toBeLessThan(left.height / 2)

  // across, down past the half, and to the last corner
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowDown'])
    await title.press(key)
  const opposite = await windowState(notes)
  expect(opposite).toMatchObject({
    width: corner.width,
    height: corner.height
  })
  expect(opposite.x).toBeGreaterThan(corner.x + corner.width)
  expect(opposite.y).toBeGreaterThan(corner.y + corner.height)

  // up to the right half, and away from the edge
  await title.press('ArrowUp')
  await title.press('ArrowLeft')
  expect(await windowState(notes)).toEqual(loose)
})

test('windows lie in the same order after a reload', async ({ page }) => {
  await openDesktop(page, {
    'memory-app': { x: 40, y: 40 },
    'notes-app': [
      { x: 600, y: 60 },
      { x: 700, y: 160 }
    ]
  })
  const memory = page.locator('memory-app')
  const notes = page.locator('notes-app')
  const order = async () => {
    const wins = [notes.nth(0), notes.nth(1), memory]
    const states = await Promise.all(wins.map(windowState))
    return states.map(({ z }) => z)
  }
  await memory.locator('.title').click()
  await notes.first().locator('.title').click()
  const before = await order()

  await page.reload()

  expect(await order()).toEqual(before)
  await expect(notes.first()).toHaveClass(/focused/)
})

test('Ctrl and the key below Esc switch windows', async ({ page }) => {
  await openDesktop(page, {
    'memory-app': { x: 40, y: 40 },
    'notes-app': { x: 500, y: 60 },
    'about-app': { x: 950, y: 60, tucked: true }
  })
  const panel = page.locator('window-switcher .panel')
  await page.locator('notes-app .title').click()

  await page.keyboard.down('Control')
  await page.keyboard.press('Backquote')
  await expect(panel.locator('li')).toHaveCount(3)
  await page.keyboard.up('Control')
  await expect(panel).toBeHidden()
  await expect(page.locator('notes-app')).not.toHaveClass(/focused/)

  // back again: the two last used windows alternate
  await page.keyboard.press('Control+Backquote')
  await expect(page.locator('notes-app')).toHaveClass(/focused/)
  await expect(page.locator('notes-app')).toBeFocused()
})

test('positions saved by older versions still load', async ({ page }) => {
  await openDesktop(page, {
    'memory-app': { x: 60, y: 70 }, // one object per app
    'notes-app': [
      { x: 700, y: 80 }, // only x and y
      { x: 820, y: 400, snap: 'sideways', width: 'wide', tucked: 'no' }
    ]
  })

  expect(await windowState(page.locator('memory-app'))).toMatchObject({
    x: 60,
    y: 70
  })
  const notes = page.locator('notes-app')
  expect(await windowState(notes.nth(0))).toMatchObject({ x: 700, y: 80 })
  expect(await windowState(notes.nth(1))).toMatchObject({ x: 820, y: 400 })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('one sheet at a time, the others wait as tabs', async ({ page }) => {
    const memory = page.locator('memory-app')
    const notes = page.locator('notes-app')
    const tabs = page.locator('app-icons .tab')

    // (memory and notes are open, see beforeEach)
    await expect(notes).toBeVisible()
    await expect(memory).toBeHidden()
    const { x, width } = await windowState(notes)
    expect(x).toBe(8)
    expect(width).toBe(374)

    await expect(tabs).toHaveText(['Memory game'])
    await tabs.click()
    await expect(memory).toBeVisible()
    await expect(notes).toBeHidden()
    await expect(tabs).toHaveText(['Notes'])

    await memory.locator('.close').click()
    await expect(notes).toBeVisible()
    await expect(tabs).toHaveCount(0)

    // the places they have on a bigger screen are left alone
    expect(await savedPosition(page, 'notes-app')).toEqual([{ x: 800, y: 60 }])
  })
})
