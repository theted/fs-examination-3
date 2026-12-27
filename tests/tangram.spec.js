import { test } from '@playwright/test'
import {
  expect,
  mouseDrag,
  openDesktop,
  trackErrors,
  windowState
} from './helpers.js'
import {
  cornersAt,
  figureNamed,
  figures,
  isLaid,
  pointsIn
} from '../src/js/tangram-shapes.js'

const win = (page) => page.locator('tangram-app')
const piece = (page, name) => win(page).getByRole('button', { name })
const button = (page, name) => win(page).locator(`.actions [name="${name}"]`)
const status = (page) => win(page).locator('.status')
const table = async (page, figure) =>
  page.evaluate(
    (name) => JSON.parse(localStorage.getItem('tangram')).tables[name],
    figure
  )

/** The point a piece turns around; the middle of its box can be outside it */
const middle = async (locator) => {
  await windowState(win(locator.page())) // (waits until it lies still)
  await expect
    .poll(() => locator.evaluate((el) => el.getAnimations().length))
    .toBe(0)
  return locator.evaluate((el) => {
    const { e, f } = el.getScreenCTM()
    return { x: e, y: f }
  })
}

const tap = async (locator) => {
  const { x, y } = await middle(locator)
  await locator.page().mouse.click(x, y)
}

/** px per square of the grid */
const unit = (page) =>
  win(page)
    .locator('.board')
    .evaluate((el) => el.clientWidth / el.viewBox.baseVal.width)

test.beforeEach(async ({ page }) => {
  await openDesktop(page, { 'tangram-app': { x: 100, y: 50 } })
})

test('a dragged piece lands on the grid, and is still there after a reload', async ({
  page
}) => {
  const errors = trackErrors(page)
  const square = piece(page, 'Green square')
  const from = await middle(square)
  const size = await unit(page)

  // a bit off: 6.3 squares to the left and 3.8 up
  await mouseDrag(page, from, {
    x: from.x - 6.3 * size,
    y: from.y - 3.8 * size
  })

  const to = await middle(square)
  expect(to.x).toBeCloseTo(from.x - 6 * size, 0)
  expect(to.y).toBeCloseTo(from.y - 4 * size, 0)

  await page.reload()
  const after = await middle(square)
  expect(after.x).toBeCloseTo(to.x, 0)
  expect(after.y).toBeCloseTo(to.y, 0)
  expect(errors).toEqual([])
})

test('a tap turns a piece, and eight taps bring it back', async ({ page }) => {
  const triangle = piece(page, 'Small pink triangle')
  await expect(triangle).toHaveAccessibleName(/turned 225 degrees/)
  const before = await middle(triangle)

  await tap(triangle)
  await expect(triangle).toHaveAccessibleName(/turned 270 degrees/)
  for (let i = 0; i < 7; i++) await tap(triangle)

  await expect(triangle).toHaveAccessibleName(/turned 225 degrees/)
  const after = await middle(triangle)
  expect(after.x).toBeCloseTo(before.x, 0)
  expect(after.y).toBeCloseTo(before.y, 0)
})

test('only the parallelogram has another side', async ({ page }) => {
  await piece(page, 'Large red triangle').focus()
  await expect(button(page, 'flip')).toBeDisabled()
  await piece(page, 'Lilac parallelogram').focus()
  await button(page, 'flip').click()
  await expect(piece(page, 'Lilac parallelogram')).toHaveAccessibleName(
    /flipped/
  )
})

test('a figure can be laid with the keyboard alone', async ({ page }) => {
  const { name, solution } = figureNamed('square')
  await win(page).getByRole('button', { name, exact: true }).click()

  for (const [i, goal] of solution.entries()) {
    await win(page).locator('.piece').nth(i).focus()
    if (goal.flip) await page.keyboard.press('f')
    // one step right and back, to have a saved place to look at
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    const place = async () => (await table(page, name))[i]
    while ((await place())[2] !== goal.turn) await page.keyboard.press('r')

    const [x, y] = await place()
    const [byX, byY] = [Math.round(goal.x - x), Math.round(goal.y - y)]
    for (let n = 0; n < Math.abs(byX); n++)
      await page.keyboard.press(byX < 0 ? 'ArrowLeft' : 'ArrowRight')
    for (let n = 0; n < Math.abs(byY); n++)
      await page.keyboard.press(byY < 0 ? 'ArrowUp' : 'ArrowDown')
  }

  await expect(status(page)).toHaveText('That’s the square.')
})

test('every figure takes all seven pieces, laid on the grid', () => {
  for (const { name, solution } of figures) {
    // 16 squares, in quarters: less would mean that pieces overlap
    expect(pointsIn(solution), name).toHaveLength(64)
    for (const [i, place] of solution.entries())
      for (const n of cornersAt(i, place).flat())
        expect(Math.abs(n - Math.round(n)), name).toBeLessThan(1e-9)
    expect(isLaid({ solution }, solution)).toBe(true)
    const moved = solution.with(3, { ...solution[3], x: solution[3].x + 1 })
    expect(isLaid({ solution }, moved)).toBe(false)
  }
})

test('hints finish a figure, which can be left on the mat', async ({
  page
}) => {
  const errors = trackErrors(page)
  const thumb = win(page).getByRole('button', { name: /^rabbit/ })
  await expect(thumb).toHaveAccessibleName('rabbit')
  for (let i = 0; i < 7; i++) {
    await expect(button(page, 'next')).toBeHidden()
    await button(page, 'hint').press('Enter')
  }

  await expect(status(page)).toHaveText('That’s the rabbit.')
  await expect(thumb).toHaveAccessibleName('rabbit, finished')
  await expect(button(page, 'next')).toBeFocused()

  const onMat = page.locator('desk-mat .figures svg')
  await button(page, 'leave').click()
  await expect(onMat).toHaveCount(1)
  await page.reload()
  await expect(onMat).toHaveCount(1)
  await expect(status(page)).toHaveText('That’s the rabbit.')
  await button(page, 'leave').click()
  await expect(onMat).toHaveCount(0)

  await button(page, 'next').click()
  await expect(
    win(page).getByRole('button', { name: 'dancer' })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(status(page)).toContainText('Drag a piece')
  // and the rabbit is still finished when you go back to it
  await thumb.click()
  await expect(button(page, 'next')).toBeVisible()
  await button(page, 'restart').click()
  await expect(button(page, 'hint')).toBeVisible()
  expect(await table(page, 'rabbit')).toEqual(Array(7).fill(null))
  expect(errors).toEqual([])
})

test('damaged saved tables are laid out anew', async ({ page }) => {
  const errors = trackErrors(page)
  await openDesktop(page, {
    'tangram-app': [
      { x: 100, y: 50, view: 'unicorn' },
      { x: 200, y: 90 }
    ],
    tangram: {
      latest: 'dragon',
      solved: ['fox', '<img src=x onerror=alert(1)>', 4],
      tables: { rabbit: [[1, 'x', 2], 'no', [1e9, 1, 1]], fox: 'nope' }
    },
    'mat-figures': ['fox', '<img src=x>', null]
  })
  await expect(win(page)).toHaveCount(2)
  await expect(
    win(page).first().getByRole('button', { name: 'fox, finished' })
  ).toBeVisible()
  await expect(page.locator('desk-mat .figures svg')).toHaveCount(1)
  await expect(page.locator('desk-mat img, tangram-app img')).toHaveCount(0)
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('the pieces wait below the figure, all in view', async ({ page }) => {
    await middle(piece(page, 'Green square')) // (the window lies still)
    const board = await win(page).locator('.board').boundingBox()
    // the outlines themselves: boxes around turned shapes are too large
    const points = await win(page)
      .locator('.piece path')
      .evaluateAll((paths) =>
        paths.flatMap((path) =>
          Array.from({ length: 40 }, (_, i) => {
            const at = (path.getTotalLength() * i) / 40
            const { x, y } = path
              .getPointAtLength(at)
              .matrixTransform(path.getScreenCTM())
            return { x, y }
          })
        )
      )
    for (const { x, y } of points) {
      expect(x).toBeGreaterThan(board.x)
      expect(x).toBeLessThan(board.x + board.width)
      expect(y).toBeGreaterThan(board.y + board.height / 2)
      expect(y).toBeLessThan(board.y + board.height)
    }
    const square = piece(page, 'Green square')
    await expect(square).toHaveAccessibleName(/turned 135 degrees/)
    const { x, y } = await middle(square)
    await page.touchscreen.tap(x, y)
    await expect(square).toHaveAccessibleName(/turned 180 degrees/)
  })
})
