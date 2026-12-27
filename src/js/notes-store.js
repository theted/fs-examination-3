/**
 * The saved notes: a list of titles, the text of each note under a key of its
 * own, and a pile of deleted notes that can be put back.
 */
import storage from './storage.js'
import { safify } from './helpers.js'

const listKey = 'notes'
const deletedKey = 'notes-deleted'

/** Text that could not be saved as a note yet, e.g. for lack of a title */
const draftKey = 'notes-draft'

/** How long a deleted note can be put back */
export const daysKept = 30
const keptFor = daysKept * 24 * 60 * 60 * 1000 // ms

// the notes everyone used to start with; they only stay on the list for
// someone who wrote something in them
const oldDefaultNotes = ['Foo', 'Bar', 'Ny notering']

/**
 * Storage key for a note's content. The whole title is percent-encoded, so
 * different titles (å/ä/ö included) never share a key.
 */
const noteKey = (title) => `note-${encodeURIComponent(title)}`

/** The key notes were saved under before titles were encoded */
const legacyNoteKey = (title) => `note-${safify(title)}`

/** @returns {string[]} titles of all saved notes */
export const loadNotes = () =>
  storage.getList(listKey)?.filter((title) => typeof title === 'string') ??
  oldDefaultNotes.filter(
    (title) => storage.get(noteKey(title)) || storage.get(legacyNoteKey(title))
  )

/** @param {string[]} titles */
const saveNotes = (titles) => {
  storage.setJSON(listKey, titles)
  storage.announce(listKey)
}

/** @returns {string|null} the text of a note */
export const noteText = (title) => storage.get(noteKey(title))

/**
 * Save a note, and put its title on the list
 * @param {string} title
 * @param {string} text
 * @param {string|null} previous - the title it had, null for a new note
 * @returns {boolean} false if the browser refused to keep it
 */
export const saveNote = (title, text, previous) => {
  const saved = storage.set(noteKey(title), text)
  if (saved && previous !== null && previous !== title)
    storage.remove(noteKey(previous))

  // (another window may have renamed it meanwhile)
  const notes = loadNotes().filter(
    (note) => note !== previous || note === title
  )
  if (!notes.includes(title)) notes.push(title)
  saveNotes(notes)
  return saved
}

/** @returns {{title: string, content: string}|null} */
export const loadDraft = () => storage.getJSON(draftKey)
export const saveDraft = (draft) => storage.setJSON(draftKey, draft)
export const removeDraft = () => storage.remove(draftKey)

/**
 * @typedef {{title: string, content: string, index: number,
 *   deletedAt: number}} DeletedNote - index is its place on the list
 */

const isDeletedNote = (note) =>
  typeof note?.title === 'string' &&
  typeof note.content === 'string' &&
  Number.isFinite(note.deletedAt)

/** @returns {DeletedNote[]} the notes that can be put back, oldest first */
export const loadDeleted = () =>
  (storage.getList(deletedKey) ?? [])
    .filter(isDeletedNote)
    .filter(({ deletedAt }) => deletedAt > Date.now() - keptFor)

const isSame = (a, b) => a.title === b.title && a.deletedAt === b.deletedAt

/** Whether a note is on the pile, and not put back yet */
export const isDeleted = (note) =>
  loadDeleted().some((other) => isSame(note, other))

/**
 * Take a note, or an unsaved draft, off the list and onto the pile
 * @param {string|null} title - null for the draft
 * @returns {DeletedNote|null} null if the browser has no room for the pile,
 *   and the note is still there
 */
export const deleteNote = (title) => {
  const draft = title === null ? loadDraft() : null
  const content = (draft ? draft.content : noteText(title)) ?? ''
  const pile = loadDeleted()
  const note = {
    title: title ?? (draft?.title || 'Untitled note'),
    content,
    index: title === null ? Infinity : loadNotes().indexOf(title),
    deletedAt: Date.now()
  }

  // its own text goes first, to make room for it on the pile
  if (title === null) removeDraft()
  else storage.remove(noteKey(title))
  if (!storage.setJSON(deletedKey, [...pile, note])) {
    const isBack =
      title === null ? saveDraft(draft) : storage.set(noteKey(title), content)
    if (isBack) {
      storage.setJSON(deletedKey, pile)
      return null
    }
    // nothing can be saved here at all: the pile lasts as long as the page
    if (title === null) removeDraft()
    else storage.remove(noteKey(title))
  }

  saveNotes(loadNotes().filter((other) => other !== title))
  return note
}

/** @param {string} title */
const freeTitle = (title) => {
  const notes = loadNotes()
  if (!notes.includes(title)) return title
  let n = 2
  while (notes.includes(`${title} (${n})`)) n++
  return `${title} (${n})`
}

/**
 * Put a deleted note back where it was on the list
 * @param {DeletedNote} note
 * @returns {string|null} its title, which gets a number if it is taken by now;
 *   null if it is not on the pile any more, or could not be saved
 */
export const putBack = (note) => {
  if (!isDeleted(note)) return null
  const pile = loadDeleted()
  const rest = pile.filter((other) => !isSame(note, other))

  const title = freeTitle(note.title)
  const isRoom = storage.setJSON(deletedKey, rest)
  if (!storage.set(noteKey(title), note.content) && isRoom) {
    storage.remove(noteKey(title))
    storage.setJSON(deletedKey, pile)
    return null
  }
  const { index } = note
  const notes = loadNotes()
  // (JSON has no Infinity, so a saved index can be null)
  notes.splice(Number.isInteger(index) ? index : notes.length, 0, title)
  saveNotes(notes)
  return title
}

/** Throw the whole pile away */
export const emptyDeleted = () => {
  storage.remove(deletedKey)
  storage.announce(deletedKey)
}

/**
 * Run a callback when the notes change, here or in another tab
 * @param {() => void} callback
 * @returns {() => void} call it to stop listening
 */
export const onNotesChange = (callback) =>
  storage.subscribe(({ key }) => {
    if (key === listKey || key === deletedKey) callback()
  })

/**
 * One-off move of note contents from the old, lossy keys to the new ones.
 * Titles that used to share a key (the earlier data loss) each get a copy
 * of what is stored there. Old keys are removed only after all are copied.
 */
const migrateNoteKeys = () => {
  if (storage.get('notes-keys-v2')) return
  const legacyKeys = new Set()
  for (const title of loadNotes()) {
    const legacy = legacyNoteKey(title)
    const content = storage.get(legacy)
    if (content === null) continue
    legacyKeys.add(legacy)
    if (storage.get(noteKey(title)) === null)
      storage.set(noteKey(title), content)
  }
  for (const key of legacyKeys) {
    // a legacy key can equal a new key (plain ASCII, no spaces); keep those
    const isNewKey = loadNotes().some((title) => noteKey(title) === key)
    if (!isNewKey) storage.remove(key)
  }
  storage.set('notes-keys-v2', 'true')
}

/** Bring what is saved up to date; call it before reading any notes */
export const prepareNotes = () => {
  migrateNoteKeys()
  // the text of notes that were deleted long ago goes for good
  const saved = storage.getList(deletedKey)
  const kept = loadDeleted()
  if (saved && saved.length !== kept.length) storage.setJSON(deletedKey, kept)
}
