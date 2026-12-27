import { test } from '@playwright/test'
import { expect, mouseDrag, openDesktop, trackErrors } from './helpers.js'

const cuts = (page) => page.locator('snowflake-app .paper path')
const onMat = (page) => page.locator('desk-mat .flake')

test.beforeEach(async ({ page }) => {
  await openDesktop(page, {
    'snowflake-app': { x: 100, y: 100 },
    'snowflake-draft': []
  })
})

test('drawing around a piece of the folded paper cuts it out', async ({
  page
}) => {
  const errors = trackErrors(page)
  const box = await page.locator('snowflake-app .folded').boundingBox()
  const at = (x, y) => ({ x: box.x + box.width * x, y: box.y + box.height * y })
  await expect(cuts(page)).toHaveCount(0)

  // a click, or a straight line, cuts nothing out
  await mouseDrag(page, at(0.3, 0.5), at(0.3, 0.5))
  await expect(cuts(page)).toHaveCount(0)

  await page.mouse.move(at(0.2, 0.4).x, at(0.2, 0.4).y)
  await page.mouse.down()
  for (const [x, y] of [
    [0.4, 0.4],
    [0.4, 0.55],
    [0.2, 0.55]
  ])
    await page.mouse.move(at(x, y).x, at(x, y).y, { steps: 4 })
  await page.mouse.up()
  await expect(cuts(page)).toHaveCount(1)
  // the same cut in every fold: one wedge, used twelve times
  await expect(page.locator('snowflake-app .result use')).toHaveCount(12)

  await page.reload()
  await expect(cuts(page)).toHaveCount(1)
  await page.locator('snowflake-app [name="undo"]').click()
  await expect(cuts(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('works without a pointer: random cuts, left on the mat', async ({
  page
}) => {
  const button = (name) => page.locator(`snowflake-app [name="${name}"]`)
  await expect(button('take-down')).toBeDisabled()
  await button('cut').press('Enter')
  await button('cut').press('Enter')
  await expect(cuts(page)).toHaveCount(2)

  await button('leave').press('Enter')
  await expect(onMat(page)).toHaveCount(1)
  await page.reload()
  await expect(onMat(page)).toHaveCount(1)

  await button('take-down').press('Enter')
  await expect(onMat(page)).toHaveCount(0)
})

test('saved snowflakes are drawn only if they are lists of numbers', async ({
  page
}) => {
  const errors = trackErrors(page)
  const good = [
    [0, -30],
    [10, -38],
    [0, -46]
  ]
  const bad = [
    ['0"/><img src=x onerror=alert(1)>', 1],
    [1, 2],
    [3, 4]
  ]
  await openDesktop(page, {
    'snowflake-app': { x: 100, y: 100 },
    'snowflake-draft': [good, bad],
    snowflakes: [{ cuts: [bad] }, { cuts: [good] }, null, 'x']
  })

  await expect(cuts(page)).toHaveCount(1)
  await expect(onMat(page)).toHaveCount(1)
  await expect(page.locator('desk-mat img, snowflake-app img')).toHaveCount(0)
  expect(errors).toEqual([])
})
