/**
 * Notes module
 */
import notesCss from '../css/components/notes.css?inline'
import AppWindow from './appwindow.js'
import storage from './storage.js'
import htmlTemplate from './notes.html.js'
import { addTo, safify, stylesheet } from './helpers.js'

const sheet = stylesheet(notesCss)

// the notes everyone used to start with; they only stay on the list for
// someone who wrote something in them
const oldDefaultNotes = ['Foo', 'Bar', 'Ny notering']

/** @returns {string[]} titles of all saved notes */
const loadNotes = () =>
  storage.getList('notes')?.filter((title) => typeof title === 'string') ??
  oldDefaultNotes.filter(
    (title) => storage.get(noteKey(title)) || storage.get(legacyNoteKey(title))
  )

/** @param {string[]} titles */
const saveNotes = (titles) => {
  storage.setJSON('notes', titles)
  storage.announce('notes')
}

/** Text that could not be saved as a note yet, e.g. for lack of a title */
const draftKey = 'notes-draft'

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
  #edited = false // has changes that are not saved yet
  #unsubscribe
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
    this.#editor.addEventListener('input', () => {
      this.#edited = true
      this.#setStatus('')
    })

    migrateNoteKeys()
    this.showList()
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener('pagehide', this.#keepEdits)
    // another Notes window added, renamed or changed a note
    this.#unsubscribe ??= storage.subscribe(({ key }) => {
      if (key === 'notes') this.#refresh()
    })
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener('pagehide', this.#keepEdits)
    this.#unsubscribe?.()
    this.#unsubscribe = null
  }

  destroy() {
    this.#keepEdits()
    super.destroy()
  }

  /**
   * Show the list of notes
   */
  showList() {
    this.#keepEdits()
    this.#currentNote = null
    this.setTitle('Notes')
    this.#showTitles()
    this.#showEditor(false)
  }

  #showTitles() {
    const notes = loadNotes()
    if (notes.length === 0) {
      this.#list.replaceChildren()
      addTo(
        this.#list,
        'p',
        'No notes yet. What you write stays in this browser.',
        'empty'
      )
      return
    }

    const list = document.createElement('ul')
    list.classList.add('list')
    for (const title of notes) {
      const note = addTo(addTo(list, 'li'), 'button', title, 'note')
      note.type = 'button'
      // the first line of the note, shown next to its title (notes.css)
      const [firstLine] = (storage.get(noteKey(title)) ?? '')
        .trim()
        .split('\n', 1)
      note.dataset.excerpt = firstLine.slice(0, 80)
      note.addEventListener('click', () => this.openNote(title))
    }
    this.#list.replaceChildren(list)
  }

  /**
   * Catch up with a change made in another Notes window
   */
  #refresh() {
    this.#showTitles()
    if (!this.#currentNote || this.#edited) return
    // (a note that was renamed over there stays readable here)
    this.#contentInput.value =
      storage.get(noteKey(this.#currentNote)) ?? this.#contentInput.value
  }

  /**
   * Open a saved note for editing
   * @param {string} title
   */
  openNote(title) {
    this.#keepEdits()
    this.#currentNote = title
    this.#titleInput.value = title
    this.#contentInput.value = storage.get(noteKey(title)) ?? ''
    this.setTitle(title)
    this.#showEditor(true)
  }

  /**
   * Edit a new note: empty, or the draft that was left unsaved
   */
  newNote() {
    this.#keepEdits()
    const draft = storage.getJSON(draftKey)
    this.#currentNote = null
    this.#titleInput.value = draft?.title ?? ''
    this.#contentInput.value = draft?.content ?? ''
    this.setTitle('New note')
    this.#showEditor(true)
    if (draft) this.#setStatus('Unsaved note from last time')
    this.#titleInput.focus()
  }

  /**
   * Save the note being edited; a new title adds (or renames) the note
   */
  save() {
    const title = this.#titleInput.value.trim()

    // a note needs a title
    if (!title) {
      this.#setStatus('Give the note a title first')
      this.#titleInput.focus()
      return
    }

    // never silently overwrite another note
    if (title !== this.#currentNote && loadNotes().includes(title)) {
      this.#setStatus(`A note called "${title}" already exists`)
      this.#titleInput.focus()
      return
    }

    const saved = this.#store(title)
    this.setTitle(title)
    this.#setStatus(
      saved ? 'Saved' : 'Not saved: the browser’s storage is full or blocked'
    )
  }

  /**
   * Save the note under a title that is free to use
   * @param {string} title
   * @returns {boolean} false if the browser refused to keep it
   */
  #store(title) {
    const previous = this.#currentNote
    const saved = storage.set(noteKey(title), this.#contentInput.value)
    if (saved && previous === null) storage.remove(draftKey)
    if (saved && previous !== null && previous !== title)
      storage.remove(noteKey(previous))

    this.#currentNote = title
    this.#edited = false

    // put the title on the list, also if another window renamed it meanwhile
    const notes = loadNotes().filter(
      (note) => note !== previous || note === title
    )
    if (!notes.includes(title)) notes.push(title)
    saveNotes(notes)
    return saved
  }

  /**
   * Don't lose what was written when the note is left without saving it:
   * leaving for the list, closing the window, or closing the page
   */
  #keepEdits = () => {
    if (!this.#edited) return
    this.#edited = false

    const title = this.#titleInput.value.trim()
    const taken = title !== this.#currentNote && loadNotes().includes(title)
    if (title && !taken) this.#store(title)
    else if (this.#currentNote) this.#store(this.#currentNote)
    else storage.setJSON(draftKey, { title, content: this.#contentInput.value })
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
