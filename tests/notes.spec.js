import { test } from '@playwright/test'
import { expect, openApp, openDesktop } from './helpers.js'

const savedNotes = ['Foo', 'Bar', 'Ny notering']

test.beforeEach(async ({ page }) => {
  await openDesktop(page, {
    'notes-app': { x: 40, y: 40 },
    notes: savedNotes
  })
})

test('lists notes and opens one for editing', async ({ page }) => {
  const notes = page.locator('notes-app')
  await expect(notes.locator('#notes-list button')).toHaveText([
    'Foo',
    'Bar',
    'Ny notering'
  ])

  await notes.locator('#notes-list button', { hasText: 'Foo' }).click()

  await expect(notes.locator('#notes-edit')).toBeVisible()
  await expect(notes.locator('input[name="title"]')).toHaveValue('Foo')
  await expect(notes.locator('.title h3')).toHaveText('Foo')
})

test('a saved note keeps its content', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list button', { hasText: 'Bar' }).click()
  await notes.locator('textarea[name="note"]').fill('Remember the milk')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()

  await expect(notes.locator('#notes-list')).toBeVisible()
  await notes.locator('#notes-list button', { hasText: 'Bar' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue(
    'Remember the milk'
  )
})

test('a new note is added to the list and kept after a reload', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  await notes.locator('button[name="new"]').click()
  await notes.locator('input[name="title"]').fill('Shopping')
  await notes.locator('textarea[name="note"]').fill('Eggs')
  await notes.locator('button[name="save"]').click()
  await expect(notes.locator('.title h3')).toHaveText('Shopping')

  await page.reload()
  await expect(notes.locator('#notes-list button')).toHaveText([
    'Foo',
    'Bar',
    'Ny notering',
    'Shopping'
  ])
  await notes.locator('#notes-list button', { hasText: 'Shopping' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue('Eggs')
})

test('changing the title renames the note', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list button', { hasText: 'Foo' }).click()
  await notes.locator('input[name="title"]').fill('Ideas')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()

  await expect(notes.locator('#notes-list button')).toHaveText([
    'Bar',
    'Ny notering',
    'Ideas'
  ])
})

test('a note needs a title', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('button[name="new"]').click()
  await notes.locator('textarea[name="note"]').fill('No title')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()

  await expect(notes.locator('#notes-list button')).toHaveCount(3)
})

test('titles that differ only in non-ASCII letters keep their own content', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  const titles = ['Åsa', 'Öl', 'Ärenden']
  for (const title of titles) {
    await notes.locator('button[name="new"]').click()
    await notes.locator('input[name="title"]').fill(title)
    await notes.locator('textarea[name="note"]').fill(`content of ${title}`)
    await notes.locator('button[name="save"]').click()
    await notes.locator('button[name="close"]').click()
  }

  await page.reload()
  for (const title of titles) {
    await notes.locator('#notes-list button', { hasText: title }).click()
    await expect(notes.locator('textarea[name="note"]')).toHaveValue(
      `content of ${title}`
    )
    await notes.locator('button[name="close"]').click()
  }
})

test('saving a new note with an existing title is refused', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list button', { hasText: 'Foo' }).click()
  await notes.locator('textarea[name="note"]').fill('original')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()

  await notes.locator('button[name="new"]').click()
  await notes.locator('input[name="title"]').fill('Foo')
  await notes.locator('textarea[name="note"]').fill('clobber')
  await notes.locator('button[name="save"]').click()
  await expect(notes.locator('.status')).toContainText('already exists')
  await notes.locator('button[name="close"]').click()

  await notes.locator('#notes-list button', { hasText: 'Foo' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue('original')
})

test('renaming a note onto an existing title is refused', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list button', { hasText: 'Foo' }).click()
  await notes.locator('input[name="title"]').fill('Bar')
  await notes.locator('button[name="save"]').click()
  await expect(notes.locator('.status')).toContainText('already exists')
  await notes.locator('button[name="close"]').click()
  await expect(notes.locator('#notes-list button')).toHaveText([
    'Foo',
    'Bar',
    'Ny notering'
  ])
})

test('notes saved under the old keys are migrated on load', async ({
  page
}) => {
  await openDesktop(page, {
    'notes-app': { x: 40, y: 40 },
    notes: ['Åsa', 'Plain note'],
    'note-sa': 'old åsa content',
    'note-plain_note': 'old plain content'
  })
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list button', { hasText: 'Åsa' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue(
    'old åsa content'
  )
  await notes.locator('button[name="close"]').click()
  await notes.locator('#notes-list button', { hasText: 'Plain note' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue(
    'old plain content'
  )
  expect(await page.evaluate(() => localStorage.getItem('note-sa'))).toBeNull()
})

test('edits survive closing the window, or the page, without saving', async ({
  page
}) => {
  const notes = page.locator('notes-app')
  const text = notes.locator('textarea[name="note"]')
  const openFoo = () =>
    notes.locator('#notes-list button', { hasText: 'Foo' }).click()

  await openFoo()
  await text.fill('written, then back to the list')
  await notes.locator('button[name="close"]').click()
  await openFoo()
  await expect(text).toHaveValue('written, then back to the list')

  await text.fill('written, then reloaded')
  await page.reload()
  await openFoo()
  await expect(text).toHaveValue('written, then reloaded')

  await text.fill('written, then closed')
  await notes.locator('.close').click()
  await expect(notes).toHaveCount(0)
  await openApp(page, 'notes')
  await openFoo()
  await expect(text).toHaveValue('written, then closed')
})

test('a note without a title is kept as a draft', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('button[name="new"]').click()
  await notes.locator('textarea[name="note"]').fill('No title yet')
  await notes.locator('.close').click()
  await expect(notes).toHaveCount(0)

  await openApp(page, 'notes')
  await expect(notes.locator('#notes-list button')).toHaveCount(3)
  await notes.locator('button[name="new"]').click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue(
    'No title yet'
  )

  // once saved it is no draft any more
  await notes.locator('input[name="title"]').fill('Now it has one')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()
  await notes.locator('button[name="new"]').click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue('')
})

test('two windows on the same notes do not lose each other’s work', async ({
  page
}) => {
  await openDesktop(page, {
    'notes-app': [
      { x: 40, y: 40 },
      { x: 700, y: 40 }
    ],
    notes: savedNotes
  })
  const [one, two] = [
    page.locator('notes-app').nth(0),
    page.locator('notes-app').nth(1)
  ]
  await two.locator('#notes-list button', { hasText: 'Foo' }).click()

  // renamed in one window, then edited in the other under the old title
  await one.locator('#notes-list button', { hasText: 'Foo' }).click()
  await one.locator('input[name="title"]').fill('Renamed')
  await one.locator('button[name="save"]').click()
  await two.locator('textarea[name="note"]').fill('still here')
  await two.locator('button[name="save"]').click()

  await one.locator('button[name="close"]').click()
  await expect(one.locator('#notes-list button')).toHaveText([
    'Bar',
    'Ny notering',
    'Renamed',
    'Foo'
  ])
  await one.locator('#notes-list button', { hasText: 'Foo' }).click()
  await expect(one.locator('textarea[name="note"]')).toHaveValue('still here')
})

test('starts empty, but keeps what was written in the old example notes', async ({
  page
}) => {
  const list = page.locator('notes-app #notes-list')
  await openDesktop(page, { 'notes-app': { x: 40, y: 40 } })
  await expect(list).toContainText('No notes yet')

  // the list itself was only saved once a note was added or renamed
  await openDesktop(page, {
    'notes-app': { x: 40, y: 40 },
    'note-Foo': 'written in an example note',
    'note-ny_notering': 'and in another, long ago'
  })
  await expect(list.locator('button')).toHaveText(['Foo', 'Ny notering'])
})
