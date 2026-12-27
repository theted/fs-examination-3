/**
 * Window manager module: the base class of every app window.
 *
 * Subclasses add their content to `this._contentElem`, can listen to the
 * window icon (`this._iconElem`) and set the title with `setTitle()`.
 * Position a window with its `x` and `y` attributes (in px).
 * TODO: add support for resizing windows
 */
import windowCss from '../css/components/window.css?inline'
import htmlTemplate from './appwindow.html.js'
import './app-icon.js'
import storage from './storage.js'
import Config from './config.js'
import { stylesheet } from './helpers.js'
import { controls } from './styles.js'

const windowSheet = stylesheet(windowCss)

// open windows in stacking order, top-most last
const stack = []

/** Apply the stacking order; the top-most window is the active one */
const restack = () =>
  stack.forEach((win, i) => {
    win.style.zIndex = 2 + i
    win.classList.toggle('focused', win === stack.at(-1))
  })

// open windows per element name, in opening order; their positions are saved
// together, so closing one window leaves the others' positions alone
const openByTag = new Map()

/**
 * Saved window positions of an app, one entry per window. Understands the
 * older format, a single {x, y} object for the whole app.
 * @param {string} tag - window element name, e.g. 'notes-app'
 * @returns {{x: number, y: number}[]}
 */
export const loadPositions = (tag) => {
  const saved = storage.getJSON(tag)
  const list = Array.isArray(saved) ? saved : saved ? [saved] : []
  return list.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
}

const savePositions = (tag) => {
  const wins = [...(openByTag.get(tag) ?? [])]
  if (wins.length)
    storage.setJSON(
      tag,
      wins.map((win) => win.position)
    )
  else storage.remove(tag)
}

/**
 * Bring a number into a range by starting over from the beginning, so a row
 * of offset windows continues at the other side instead of piling up
 */
const wrap = (value, min, max) => {
  if (value <= max) return Math.max(min, value)
  return max <= min ? min : min + ((value - min) % (max - min))
}

export default class AppWindow extends HTMLElement {
  static observedAttributes = ['x', 'y']

  #x = 0
  #y = 0
  #initialized = false
  #drag = null // { pointerId, offsetX, offsetY } while being dragged
  #titleElem
  #dragHandle

  constructor() {
    super()

    this.attachShadow({ mode: 'open' })
    this.shadowRoot.adoptedStyleSheets = [controls, windowSheet]
    this.shadowRoot.append(htmlTemplate.content.cloneNode(true))

    this._contentElem = this.shadowRoot.querySelector('.content')
    this._iconElem = this.shadowRoot.querySelector('.icon app-icon')
    this._iconElem.setAttribute('img', this.localName)
    this.#titleElem = this.shadowRoot.querySelector('.title h3')
    this.#dragHandle = this.shadowRoot.querySelector('.title')

    this.addEventListener('pointerdown', () => this.#raise())
    // keyboard focus moving into a window brings it to the front as well
    this.addEventListener('focusin', () => this.#raise())
    this.shadowRoot
      .querySelector('.close')
      .addEventListener('click', () => this.destroy())
    this.#setupDragEvents()
  }

  /**
   * Set the title of the window
   * @param {string} title
   */
  setTitle(title) {
    this.#titleElem.textContent = title
  }

  /**
   * Add styles for a subclass's content
   * @param {CSSStyleSheet} sheet
   */
  _addStyles(sheet) {
    this.shadowRoot.adoptedStyleSheets = [
      ...this.shadowRoot.adoptedStyleSheets,
      sheet
    ]
  }

  /**
   * Move the window
   * @param {number} x - px from the left of the page
   * @param {number} y - px from the top of the page
   */
  moveTo(x, y) {
    this.#x = x
    this.#y = y
    this.#place()
  }

  /**
   * Show the window where it belongs, or as near as the browser window
   * allows. Its own position stays as it was, so a window pushed aside by a
   * small browser window moves back when there is room again.
   */
  #place = () => {
    const [x, y] = this.isConnected
      ? this.#keepInView(this.#x, this.#y)
      : [this.#x, this.#y]
    this.style.left = `${x}px`
    this.style.top = `${y}px`
  }

  /**
   * Remove the window, with an animation
   */
  destroy() {
    if (this.classList.contains('zoomOut')) return
    this.classList.add('zoomOut')
    setTimeout(() => this.remove(), Config.animationDuration)

    // the window below takes over
    const hadFocus = this.matches(':focus-within')
    this.#leaveStack()
    const next = stack.at(-1)
    if (hadFocus) next?.focus({ preventScroll: true })
  }

  /**
   * Set up the window when it is added to the page.
   * Custom elements (v1) must not gain attributes in their constructor, so
   * everything touching the host's style, class or attributes happens here.
   */
  connectedCallback() {
    // only set up once, even if the element is moved around in the DOM
    if (this.#initialized) return
    this.#initialized = true

    // windows opened without a position start centered
    if (!this.style.left || !this.style.top) this.#center()
    // pull restored windows back on screen if needed
    this.#place()
    window.addEventListener('resize', this.#place)

    this.classList.add('zoomIn')
    // focusable by the desktop, so Tab continues inside the window
    this.tabIndex = -1
    this.#raise()
    if (!openByTag.has(this.localName)) openByTag.set(this.localName, new Set())
    openByTag.get(this.localName).add(this)
    this.#savePosition()
  }

  disconnectedCallback() {
    this.#leaveStack()
    window.removeEventListener('resize', this.#place)

    // only this window's entry goes; the app's other windows keep theirs
    openByTag.get(this.localName)?.delete(this)
    if (this.#initialized) savePositions(this.localName)
  }

  /** @returns {{x: number, y: number}} where the window is */
  get position() {
    return { x: this.#x, y: this.#y }
  }

  /**
   * Move a newly opened window so all of it is in view, above the dock
   */
  fitOnScreen() {
    const margin = 8
    const dock = 84
    const maxX = window.innerWidth - this.offsetWidth - margin
    const maxY = window.innerHeight - this.offsetHeight - dock
    this.moveTo(wrap(this.#x, margin, maxX), wrap(this.#y, margin, maxY))
    this.#savePosition()
  }

  attributeChangedCallback(name, oldValue, value) {
    if (name === 'x') this.moveTo(Number(value), this.#y)
    if (name === 'y') this.moveTo(this.#x, Number(value))
  }

  #center() {
    this.moveTo(
      Math.round((window.innerWidth - this.offsetWidth) / 2),
      Math.round((window.innerHeight - this.offsetHeight) / 2)
    )
  }

  #savePosition() {
    savePositions(this.localName)
  }

  /**
   * Raise the window to the top, keeping the order of the others, so windows
   * dragged at the same time all stay above the rest
   */
  #raise() {
    // a window that is closing stays out of the way
    if (this.classList.contains('zoomOut')) return
    const index = stack.indexOf(this)
    if (index !== -1) stack.splice(index, 1)
    stack.push(this)
    restack()
  }

  #leaveStack() {
    const index = stack.indexOf(this)
    if (index !== -1) stack.splice(index, 1)
    restack()
  }

  /**
   * Drag the window by its title bar. Pointer events give the mouse and
   * every finger their own pointerId, so several windows can be dragged at
   * the same time.
   */
  #setupDragEvents() {
    const handle = this.#dragHandle

    handle.addEventListener('pointerdown', (event) => {
      // one pointer per window: ignore extra fingers and non-primary buttons
      if (this.#drag || event.button !== 0) return

      this.#drag = {
        pointerId: event.pointerId,
        offsetX: event.clientX - this.offsetLeft,
        offsetY: event.clientY - this.offsetTop
      }
      // keep receiving this pointer's events even when it leaves the window
      handle.setPointerCapture(event.pointerId)
      this.classList.add('held')
      this.#grip(event)
    })

    handle.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.#drag?.pointerId) return

      const { offsetX, offsetY } = this.#drag
      this.moveTo(
        ...this.#keepInView(
          Math.round(event.clientX - offsetX),
          Math.round(event.clientY - offsetY)
        )
      )
      this.#grip(event)
    })

    const dragEnd = (event) => {
      if (event.pointerId !== this.#drag?.pointerId) return

      this.#drag = null
      this.classList.remove('held')
      this.#savePosition()
    }
    handle.addEventListener('pointerup', dragEnd)
    handle.addEventListener('pointercancel', dragEnd)
  }

  /**
   * Where the window is held, for the grip light (see window.css)
   * @param {PointerEvent} event
   */
  #grip(event) {
    this.style.setProperty('--grip-x', `${event.clientX - this.offsetLeft}px`)
    this.style.setProperty('--grip-y', `${event.clientY - this.offsetTop}px`)
  }

  /**
   * Limit a window position so part of the title bar stays on screen and the
   * window can always be grabbed again (e.g. a position saved on a bigger screen)
   * @param {number} x
   * @param {number} y
   * @returns {number[]} [x, y]
   */
  #keepInView(x, y) {
    const visible = 140 // px of the window kept on screen horizontally
    const minX = visible - this.offsetWidth
    const maxX = window.innerWidth - visible
    const maxY = window.innerHeight - 120 // keep the title bar above the dock

    return [Math.max(minX, Math.min(x, maxX)), Math.max(0, Math.min(y, maxY))]
  }
}

// register element
customElements.define('app-window', AppWindow)
