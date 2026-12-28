/**
 * Notes: a list of notes, an editor, and the pile of deleted notes. See
 * notes-store.js for how they are saved.
 */
import notesCss from '../css/components/notes.css?inline'
import AppWindow from './appwindow.js'
import htmlTemplate from './notes.html.js'
import { addTo, stylesheet } from './helpers.js'
import {
  daysKept,
  deleteNote,
  emptyDeleted,
  isDeleted,
  loadDeleted,
  loadDraft,
  loadNotes,
  noteText,
  onNotesChange,
  prepareNotes,
  putBack,
  removeDraft,
  saveDraft,
  saveNote
} from './notes-store.js'

const sheet = stylesheet(notesCss)

/** The buttons each page of the pad has */
const buttons = {
  list: ['pile', 'new'],
  editor: ['close', 'save'],
  pile: ['empty', 'close']
}

/** How a note starts, to show next to its title */
const excerpt = (text) => (text ?? '').trim().split('\n', 1)[0].slice(0, 80)

const countNotes = (count) =>
  `${count} deleted ${count === 1 ? 'note' : 'notes'}`

export default class NotesApp extends AppWindow {
  #page = 'list' // one of `buttons`
  #currentNote = null // title of the note being edited, null for a new note
  #edited = false // has changes that are not saved yet
  #undoable = null // the note that was deleted just now
  #unsubscribe
  #list
  #editor
  #titleInput
  #contentInput
  #status
  #buttons

  constructor() {
    super()

    this._addStyles(sheet)
    this._contentElem.append(htmlTemplate.content.cloneNode(true))

    const find = (selector) => this._contentElem.querySelector(selector)
    this.#list = find('#notes-list')
    this.#editor = find('#notes-edit')
    this.#titleInput = find('input[name="title"]')
    this.#contentInput = find('textarea[name="note"]')
    this.#status = find('.status')
    this.#buttons = Object.fromEntries(
      [...find('#notes-controls').querySelectorAll('button')].map((button) => [
        button.name,
        button
      ])
    )

    const { pile, undo, empty, close, save } = this.#buttons
    save.addEventListener('click', () => this.save())
    close.addEventListener('click', () => this.showList())
    this.#buttons.new.addEventListener('click', () => this.newNote())
    pile.addEventListener('click', () => this.showPile())
    undo.addEventListener('click', () => this.#putBack(this.#undoable))
    empty.addEventListener('click', () => this.#emptyPile())
    find('[name="delete"]').addEventListener('click', () => {
      // with the last edits, or the draft
      this.#keepEdits()
      this.#delete(this.#currentNote)
    })

    // any edit makes "Saved" out of date
    this.#editor.addEventListener('input', () => {
      this.#edited = true
      this.#setStatus('')
    })

    prepareNotes()
    this.showList()
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener('pagehide', this.#keepEdits)
    // another Notes window added, renamed, changed or deleted a note
    this.#unsubscribe ??= onNotesChange(() => this.#refresh())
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

  /** The open note, so it is open again after a reload */
  get view() {
    return this.#currentNote
  }

  set view(title) {
    if (loadNotes().includes(title)) this.openNote(title)
  }

  /**
   * Show the list of notes
   */
  showList() {
    this.#keepEdits()
    this.#currentNote = null
    this.setTitle('Notes')
    this.#showPage('list')
    this.#showTitles()
  }

  #showTitles() {
    const rows = loadNotes().map((title, i) => {
      const row = document.createElement('li')
      const note = addTo(row, 'button', title, 'note')
      note.type = 'button'
      // the first line of the note, shown next to its title (notes.css)
      note.dataset.excerpt = excerpt(noteText(title))
      note.addEventListener('click', () => this.openNote(title))

      const bin = addTo(row, 'button', '', 'bin')
      bin.type = 'button'
      bin.title = 'Delete note'
      bin.ariaLabel = `Delete ${title}`
      addTo(bin, 'app-icon').setAttribute('img', 'bin')
      bin.addEventListener('click', () => this.#delete(title))
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Delete' || event.key === 'Backspace')
          this.#delete(title)
        const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
        const next = step && this.#list.querySelectorAll('.note')[i + step]
        if (!next) return
        event.preventDefault()
        next.focus()
      })
      return row
    })
    this.#showRows(rows, 'No notes yet. What you write stays in this browser.')
  }

  /** @param {HTMLLIElement[]} rows */
  #showRows(rows, ifEmpty) {
    this.#list.replaceChildren()
    if (rows.length > 0) addTo(this.#list, 'ul', '', 'list').append(...rows)
    else addTo(this.#list, 'p', ifEmpty, 'empty')

    const deleted = loadDeleted().length
    const { pile, undo } = this.#buttons
    pile.textContent = countNotes(deleted)
    // next to "Undo" there is no room for it, nor need
    pile.classList.toggle(
      'hidden',
      this.#page !== 'list' || !deleted || Boolean(this.#undoable)
    )
    undo.classList.toggle('hidden', !this.#undoable)
  }

  /**
   * Show the deleted notes, the last one on top
   */
  showPile() {
    this.setTitle('Deleted notes')
    this.#showPage('pile')
    this.#setStatus(`Kept for ${daysKept} days`)
    this.#showDeleted()
    this.#list.querySelector('button')?.focus()
  }

  #showDeleted() {
    const rows = loadDeleted()
      .toReversed()
      .map((note) => {
        const row = document.createElement('li')
        const title = addTo(row, 'span', note.title, 'note')
        title.classList.add('deleted')
        title.dataset.excerpt = excerpt(note.content)
        const button = addTo(row, 'button', 'Put back', 'put-back')
        button.type = 'button'
        button.ariaLabel = `Put back ${note.title}`
        button.addEventListener('click', () => this.#putBack(note))
        return row
      })
    this.#showRows(rows, 'No deleted notes.')
    this.#buttons.empty.classList.toggle('hidden', rows.length === 0)
  }

  /**
   * Take a note off the list; "Undo", or the pile, brings it back
   * @param {string|null} title - null for the unsaved draft
   */
  #delete(title) {
    if (title === null && !loadDraft()) return this.showList() // it's empty
    this.#currentNote = null
    const note = deleteNote(title)
    this.showList()
    if (!note) {
      this.#setStatus('Not deleted: the browser’s storage is full')
      return
    }
    this.#undoable = note
    this.#showTitles()
    this.#setStatus(`“${note.title}” is deleted`)
    this.#buttons.undo.focus({ preventScroll: true })
  }

  /** @param {DeletedNote} note */
  #putBack(note) {
    const title = putBack(note)
    this.showList()
    this.#setStatus(
      title ? `“${title}” is back` : `“${note.title}” could not be put back`
    )
    const index = loadNotes().indexOf(title)
    this.#list.querySelectorAll('.note')[index]?.focus()
  }

  /** Ask first: this is the one thing that can't be undone */
  #emptyPile() {
    const { empty } = this.#buttons
    if (empty.dataset.sure) {
      emptyDeleted()
      this.showList()
      this.#setStatus('Deleted for good')
      this.#buttons.new.focus()
      return
    }
    empty.dataset.sure = 'true'
    empty.textContent = 'Yes, delete'
    this.#setStatus(`Delete ${loadDeleted().length} for good?`)
  }

  /**
   * Catch up with a change made in another Notes window
   */
  #refresh() {
    if (this.#page === 'pile') return this.#showDeleted()
    if (this.#undoable && !isDeleted(this.#undoable)) {
      this.#undoable = null
      this.#setStatus('')
    }
    this.#showTitles()
    const note = this.#currentNote
    if (note === null || this.#edited) return
    // (a note that was renamed over there stays readable here)
    if (noteText(note) !== null) this.#contentInput.value = noteText(note)
    else if (loadDeleted().some(({ title }) => title === note)) this.showList()
  }

  /**
   * Open a saved note for editing
   * @param {string} title
   */
  openNote(title) {
    this.#keepEdits()
    this.#currentNote = title
    this.#titleInput.value = title
    this.#contentInput.value = noteText(title) ?? ''
    this.setTitle(title)
    this.#showPage('editor')
  }

  /**
   * Edit a new note: empty, or the draft that was left unsaved
   */
  newNote() {
    this.#keepEdits()
    const draft = loadDraft()
    this.#currentNote = null
    this.#titleInput.value = draft?.title ?? ''
    this.#contentInput.value = draft?.content ?? ''
    this.setTitle('New note')
    this.#showPage('editor')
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
    this.#currentNote = title
    this.#edited = false
    const saved = saveNote(title, this.#contentInput.value, previous)
    if (saved && previous === null) removeDraft()
    this._saveView()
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
    else if (title || this.#contentInput.value)
      saveDraft({ title, content: this.#contentInput.value })
    else removeDraft()
  }

  #setStatus(text) {
    this.#status.textContent = text
  }

  /**
   * Turn to a page of the pad
   * @param {string} page - one of `buttons`
   */
  #showPage(page) {
    this.#page = page
    this.#undoable = null
    this.#setStatus('')
    this.#list.classList.toggle('hidden', page === 'editor')
    this.#editor.classList.toggle('hidden', page !== 'editor')
    for (const [name, button] of Object.entries(this.#buttons))
      button.classList.toggle('hidden', !buttons[page].includes(name))
    this.#buttons.empty.textContent = 'Delete for good'
    delete this.#buttons.empty.dataset.sure
    this._saveView()
  }
}

// register element
customElements.define('notes-app', NotesApp)
