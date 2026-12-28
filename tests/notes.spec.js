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
  await expect(notes.locator('#notes-list .note')).toHaveText([
    'Foo',
    'Bar',
    'Ny notering'
  ])

  await notes.locator('#notes-list .note', { hasText: 'Foo' }).click()

  await expect(notes.locator('#notes-edit')).toBeVisible()
  await expect(notes.locator('input[name="title"]')).toHaveValue('Foo')
  await expect(notes.locator('.title h3')).toHaveText('Foo')
})

test('a saved note keeps its content', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list .note', { hasText: 'Bar' }).click()
  await notes.locator('textarea[name="note"]').fill('Remember the milk')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()

  await expect(notes.locator('#notes-list')).toBeVisible()
  await notes.locator('#notes-list .note', { hasText: 'Bar' }).click()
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
  await notes.locator('button[name="close"]').click()
  await expect(notes.locator('#notes-list .note')).toHaveText([
    'Foo',
    'Bar',
    'Ny notering',
    'Shopping'
  ])
  await notes.locator('#notes-list .note', { hasText: 'Shopping' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue('Eggs')
})

test('changing the title renames the note', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list .note', { hasText: 'Foo' }).click()
  await notes.locator('input[name="title"]').fill('Ideas')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()

  await expect(notes.locator('#notes-list .note')).toHaveText([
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

  await expect(notes.locator('#notes-list .note')).toHaveCount(3)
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
    await notes.locator('#notes-list .note', { hasText: title }).click()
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
  await notes.locator('#notes-list .note', { hasText: 'Foo' }).click()
  await notes.locator('textarea[name="note"]').fill('original')
  await notes.locator('button[name="save"]').click()
  await notes.locator('button[name="close"]').click()

  await notes.locator('button[name="new"]').click()
  await notes.locator('input[name="title"]').fill('Foo')
  await notes.locator('textarea[name="note"]').fill('clobber')
  await notes.locator('button[name="save"]').click()
  await expect(notes.locator('.status')).toContainText('already exists')
  await notes.locator('button[name="close"]').click()

  await notes.locator('#notes-list .note', { hasText: 'Foo' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue('original')
})

test('renaming a note onto an existing title is refused', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('#notes-list .note', { hasText: 'Foo' }).click()
  await notes.locator('input[name="title"]').fill('Bar')
  await notes.locator('button[name="save"]').click()
  await expect(notes.locator('.status')).toContainText('already exists')
  await notes.locator('button[name="close"]').click()
  await expect(notes.locator('#notes-list .note')).toHaveText([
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
  await notes.locator('#notes-list .note', { hasText: 'Åsa' }).click()
  await expect(notes.locator('textarea[name="note"]')).toHaveValue(
    'old åsa content'
  )
  await notes.locator('button[name="close"]').click()
  await notes.locator('#notes-list .note', { hasText: 'Plain note' }).click()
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
    notes.locator('#notes-list .note', { hasText: 'Foo' }).click()

  await openFoo()
  await text.fill('written, then back to the list')
  await notes.locator('button[name="close"]').click()
  await openFoo()
  await expect(text).toHaveValue('written, then back to the list')

  await text.fill('written, then reloaded')
  await page.reload()
  await expect(text).toHaveValue('written, then reloaded')

  await text.fill('written, then closed')
  await notes.locator('.close').click()
  await expect(notes).toHaveCount(0)
  await openApp(page, 'notes')
  await openFoo()
  await expect(text).toHaveValue('written, then closed')
})

test('the open note is open again after a reload', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('.note', { hasText: 'Bar' }).click()
  await notes.locator('input[name="title"]').fill('Bar code')
  await page.reload()
  await expect(notes.locator('.title h3')).toHaveText('Bar code')

  // back on the list it stays on the list
  await notes.locator('button[name="close"]').click()
  await page.reload()
  await expect(notes.locator('#notes-list')).toBeVisible()

  // a note that is gone by now, or never was one
  await openDesktop(page, {
    'notes-app': [
      { x: 40, y: 40, view: 'Gone' },
      { x: 600, y: 40, view: { not: 'a title' } }
    ],
    notes: savedNotes
  })
  await expect(notes.locator('.title h3')).toHaveText(['Notes', 'Notes'])
})

test('a note without a title is kept as a draft', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('button[name="new"]').click()
  await notes.locator('textarea[name="note"]').fill('No title yet')
  await notes.locator('.close').click()
  await expect(notes).toHaveCount(0)

  await openApp(page, 'notes')
  await expect(notes.locator('#notes-list .note')).toHaveCount(3)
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

test('a new note that was erased again leaves no draft', async ({ page }) => {
  const notes = page.locator('notes-app')
  await notes.locator('button[name="new"]').click()
  await notes.locator('textarea[name="note"]').fill('never mind')
  await notes.locator('textarea[name="note"]').fill('')
  await notes.locator('button[name="close"]').click()

  await notes.locator('button[name="new"]').click()
  await expect(notes.locator('.status')).toBeEmpty()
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
  await two.locator('#notes-list .note', { hasText: 'Foo' }).click()

  // renamed in one window, then edited in the other under the old title
  await one.locator('#notes-list .note', { hasText: 'Foo' }).click()
  await one.locator('input[name="title"]').fill('Renamed')
  await one.locator('button[name="save"]').click()
  await two.locator('textarea[name="note"]').fill('still here')
  await two.locator('button[name="save"]').click()

  await one.locator('button[name="close"]').click()
  await expect(one.locator('#notes-list .note')).toHaveText([
    'Bar',
    'Ny notering',
    'Renamed',
    'Foo'
  ])
  await one.locator('#notes-list .note', { hasText: 'Foo' }).click()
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
  await expect(list.locator('.note')).toHaveText(['Foo', 'Ny notering'])
})

test.describe('deleting', () => {
  test.beforeEach(async ({ page }) => {
    await openDesktop(page, {
      'notes-app': { x: 40, y: 40 },
      notes: savedNotes,
      'note-Bar': 'the text of Bar'
    })
  })

  const parts = (page) => {
    const notes = page.locator('notes-app')
    return {
      notes,
      titles: notes.locator('#notes-list .note'),
      bin: (title) =>
        notes.getByRole('button', { name: `Delete ${title}`, exact: true }),
      button: (name) => notes.locator(`#notes-controls [name="${name}"]`)
    }
  }

  test('a deleted note comes back where it was with Undo', async ({ page }) => {
    const { notes, titles, bin, button } = parts(page)
    await titles.nth(1).hover()
    await bin('Bar').click()
    await expect(titles).toHaveText(['Foo', 'Ny notering'])
    await expect(notes.locator('.status')).toHaveText('“Bar” is deleted')
    expect(
      await page.evaluate(() => localStorage.getItem('note-Bar'))
    ).toBeNull()

    await button('undo').click()
    await expect(titles).toHaveText(savedNotes)
    await expect(button('undo')).toBeHidden()
    await expect(titles.nth(1)).toBeFocused()
    await titles.nth(1).click()
    await expect(notes.locator('textarea')).toHaveValue('the text of Bar')
  })

  test('deleted notes can be put back after a reload', async ({ page }) => {
    const { notes, titles, button } = parts(page)
    // from the editor, with an edit that wasn't saved
    await titles.nth(1).click()
    await notes.locator('textarea').fill('changed, then deleted')
    await notes.locator('[name="delete"]').click()
    // and from the keyboard
    await titles.nth(0).press('Delete')
    await expect(titles).toHaveText(['Ny notering'])

    await page.reload()
    await expect(titles).toHaveText(['Ny notering'])
    await button('pile').click()
    await expect(titles).toHaveText(['Foo', 'Bar'])
    await notes.getByRole('button', { name: 'Put back Bar' }).click()
    await expect(titles).toHaveText(['Ny notering', 'Bar'])
    await expect(button('pile')).toHaveText('1 deleted note')
    await titles.nth(1).click()
    await expect(notes.locator('textarea')).toHaveValue('changed, then deleted')
  })

  test('putting a note back never replaces another one', async ({ page }) => {
    const { notes, titles, bin, button } = parts(page)
    await titles.nth(1).hover()
    await bin('Bar').click()
    await button('new').click()
    await notes.locator('input[name="title"]').fill('Bar')
    await notes.locator('textarea').fill('a new Bar')
    await button('save').click()
    await button('close').click()

    await button('pile').click()
    await notes.getByRole('button', { name: 'Put back Bar' }).click()
    await expect(titles).toHaveText(['Foo', 'Bar (2)', 'Ny notering', 'Bar'])
    await titles.nth(1).click()
    await expect(notes.locator('textarea')).toHaveValue('the text of Bar')
  })

  test('deleting for good asks first', async ({ page }) => {
    const { titles, bin, button } = parts(page)
    await titles.nth(1).hover()
    await bin('Bar').click()
    await titles.nth(0).click()
    await button('close').click()

    await button('pile').click()
    await button('empty').click()
    // turning back leaves them alone
    await button('close').click()
    await button('pile').click()
    await expect(titles).toHaveText(['Bar'])

    await button('empty').click()
    await button('empty').click()
    await expect(titles).toHaveText(['Foo', 'Ny notering'])
    await expect(button('pile')).toBeHidden()
    const saved = await page.evaluate(() => JSON.stringify(localStorage))
    expect(saved).not.toContain('the text of Bar')
  })

  test('a draft without a title can be deleted, and put back', async ({
    page
  }) => {
    const { notes, titles, button } = parts(page)
    await button('new').click()
    await notes.locator('textarea').fill('No title yet')
    await notes.locator('[name="delete"]').click()
    await expect(titles).toHaveText(savedNotes)

    await button('new').click()
    await expect(notes.locator('textarea')).toHaveValue('')
    // nothing written: nothing to delete
    await notes.locator('[name="delete"]').click()
    await expect(button('undo')).toBeHidden()

    await button('pile').click()
    await notes.getByRole('button', { name: 'Put back Untitled note' }).click()
    await expect(titles).toHaveText([...savedNotes, 'Untitled note'])
  })

  test('the text of notes deleted long ago is removed', async ({ page }) => {
    const daysAgo = (days) => Date.now() - days * 24 * 60 * 60 * 1000
    await openDesktop(page, {
      'notes-app': { x: 40, y: 40 },
      notes: savedNotes,
      'notes-deleted': [
        { title: 'Old', content: 'old text', index: 0, deletedAt: daysAgo(31) },
        { title: 'Newer', content: '', index: 0, deletedAt: daysAgo(29) },
        { title: 'Damaged' }
      ]
    })
    const { titles, button } = parts(page)
    await button('pile').click()
    await expect(titles).toHaveText(['Newer'])
    const saved = await page.evaluate(() => JSON.stringify(localStorage))
    expect(saved).not.toContain('old text')
  })

  test('nothing is lost when the storage is full', async ({ page }) => {
    const { notes, titles, bin } = parts(page)
    await page.evaluate(() => {
      const { setItem } = Storage.prototype
      Storage.prototype.setItem = function (key, value) {
        if (key === 'notes-deleted' && value.includes('text of Bar'))
          throw new DOMException('Full', 'QuotaExceededError')
        setItem.call(this, key, value)
      }
    })
    await titles.nth(1).hover()
    await bin('Bar').click()
    await expect(notes.locator('.status')).toContainText('Not deleted')
    await expect(titles).toHaveText(savedNotes)

    await page.reload()
    await titles.nth(1).click()
    await expect(notes.locator('textarea')).toHaveValue('the text of Bar')
  })

  test('another window follows', async ({ page, context }) => {
    // in another tab of the browser, with the same note open
    const other = await context.newPage()
    await other.goto('/')
    const there = parts(other)
    await there.titles.nth(1).click()
    await expect(there.notes.locator('textarea')).toHaveValue('the text of Bar')

    const here = parts(page)
    await here.titles.nth(1).hover()
    await here.bin('Bar').click()
    await expect(there.titles).toHaveText(['Foo', 'Ny notering'])
    await there.button('pile').click()
    await there.notes.getByRole('button', { name: 'Put back Bar' }).click()

    await expect(here.titles).toHaveText(savedNotes)
    await expect(here.button('undo')).toBeHidden()
  })
})
