/**
 * Notes module
 */
import notesCss from '../css/components/notes.css?inline'
import AppWindow from './appwindow.js'
import storage from './storage.js'
import htmlTemplate from './notes.html.js'
import { addTo, safify, stylesheet } from './helpers.js'

const sheet = stylesheet(notesCss)

// notes shown before anything has been saved
const defaultNotes = ['Foo', 'Bar', 'Ny notering']

/** @returns {string[]} titles of all saved notes */
const loadNotes = () =>
  storage.getList('notes')?.filter((title) => typeof title === 'string') ??
  defaultNotes

/** @param {string[]} titles */
const saveNotes = (titles) => storage.setJSON('notes', titles)

/**
 * Storage key for a note's content. The whole title is percent-encoded, so
 * different titles (å/ä/ö included) never share a key.
 */
export const noteKey = (title) => `note-${encodeURIComponent(title)}`

/** The key notes were saved under before titles were encoded */
const legacyNoteKey = (title) => `note-${safify(title)}`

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

export default class NotesApp extends AppWindow {
  #currentNote = null // title of the note being edited, null for a new note
  #list
  #editor
  #titleInput
  #contentInput
  #saveButton
  #newButton
  #closeButton
  #status

  constructor() {
    super()

    this._addStyles(sheet)
    this._contentElem.append(htmlTemplate.content.cloneNode(true))

    this.#list = this.shadowRoot.querySelector('#notes-list')
    this.#editor = this.shadowRoot.querySelector('#notes-edit')
    this.#titleInput = this.shadowRoot.querySelector('input[name="title"]')
    this.#contentInput = this.shadowRoot.querySelector('textarea[name="note"]')
    this.#saveButton = this.shadowRoot.querySelector('button[name="save"]')
    this.#newButton = this.shadowRoot.querySelector('button[name="new"]')
    this.#closeButton = this.shadowRoot.querySelector('button[name="close"]')
    this.#status = this.shadowRoot.querySelector('.status')

    this.#saveButton.addEventListener('click', () => this.save())
    this.#closeButton.addEventListener('click', () => this.showList())
    this.#newButton.addEventListener('click', () => this.newNote())

    // any edit makes "Saved" out of date
    this.#editor.addEventListener('input', () => this.#setStatus(''))

    migrateNoteKeys()
    this.showList()
  }

  /**
   * Show the list of notes
   */
  showList() {
    this.#currentNote = null
    this.setTitle('Notes')

    const list = document.createElement('ul')
    list.classList.add('list')
    for (const title of loadNotes()) {
      const note = addTo(addTo(list, 'li'), 'button', title, 'note')
      note.type = 'button'
      note.addEventListener('click', () => this.openNote(title))
    }
    this.#list.replaceChildren(list)

    this.#showEditor(false)
  }

  /**
   * Open a saved note for editing
   * @param {string} title
   */
  openNote(title) {
    this.#currentNote = title
    this.#titleInput.value = title
    this.#contentInput.value = storage.get(noteKey(title)) ?? ''
    this.setTitle(title)
    this.#showEditor(true)
  }

  /**
   * Edit a new, empty note
   */
  newNote() {
    this.#currentNote = null
    this.#titleInput.value = ''
    this.#contentInput.value = ''
    this.setTitle('New note')
    this.#showEditor(true)
    this.#titleInput.focus()
  }

  /**
   * Save the note being edited; a new title adds (or renames) the note
   */
  save() {
    const title = this.#titleInput.value.trim()

    // a note needs a title
    if (!title) {
      this.#titleInput.focus()
      return
    }

    if (title !== this.#currentNote) {
      // never silently overwrite another note
      if (loadNotes().includes(title)) {
        this.#setStatus(`A note called "${title}" already exists`)
        this.#titleInput.focus()
        return
      }
      const notes = loadNotes().filter((note) => note !== this.#currentNote)
      if (this.#currentNote) storage.remove(noteKey(this.#currentNote))
      notes.push(title)
      saveNotes(notes)
      this.#currentNote = title
    }

    storage.set(noteKey(title), this.#contentInput.value)
    this.setTitle(title)
    this.#setStatus('Saved')
  }

  #setStatus(text) {
    this.#status.textContent = text
  }

  /**
   * Switch between the editor and the list
   * @param {boolean} editing
   */
  #showEditor(editing) {
    this.#setStatus('')
    this.#list.classList.toggle('hidden', editing)
    this.#editor.classList.toggle('hidden', !editing)
    this.#newButton.classList.toggle('hidden', editing)
    this.#saveButton.classList.toggle('hidden', !editing)
    this.#closeButton.classList.toggle('hidden', !editing)
  }
}

// register element
customElements.define('notes-app', NotesApp)
