/**
 * The base class of every app window: a sheet of paper on the mat.
 *
 * Subclasses add their content to `this._contentElem`, can listen to the
 * window icon (`this._iconElem`) and set the title with `setTitle()`.
 * Position a window with its `x` and `y` attributes (in px), or bring back a
 * saved one by setting `state` before it is added to the page.
 */
import windowCss from '../css/components/window.css?inline'
import htmlTemplate from './appwindow.html.js'
import './app-icon.js'
import Config from './config.js'
import { magnet, pageSize, square, workArea, zoneAt, zoneRect } from './desk.js'
import { showCut, showExtent } from './desk-mat.js'
import { motionReduced, stylesheet } from './helpers.js'
import { controls } from './styles.js'
import {
  activeWindow,
  addWindow,
  isCompact,
  raiseWindow,
  recentWindows,
  removeWindow,
  saveWindows,
  tabs,
  windowsChanged
} from './windows.js'

const windowSheet = stylesheet(windowCss)
const minWidth = 280
const minHeight = 180
const dragThreshold = 4 // px before a snapped window comes loose
const maxSwing = 2.2 // degrees a held sheet swings when it is dragged

const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

/**
 * Where an arrow key takes a snapped window: to the zone next to it, or loose
 * (null) when it points away from the edge. Other keys leave it be.
 */
const zoneSteps = {
  fill: { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: null },
  left: {
    ArrowUp: 'top-left',
    ArrowDown: 'bottom-left',
    ArrowRight: null
  },
  right: {
    ArrowUp: 'top-right',
    ArrowDown: 'bottom-right',
    ArrowLeft: null
  },
  'top-left': { ArrowRight: 'top-right', ArrowDown: 'left' },
  'top-right': { ArrowLeft: 'top-left', ArrowDown: 'right' },
  'bottom-left': { ArrowRight: 'bottom-right', ArrowUp: 'left' },
  'bottom-right': { ArrowLeft: 'bottom-left', ArrowUp: 'right' }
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

  // where the window is when it isn't snapped; no size means the app's own
  #x = 0
  #y = 0
  #width = null
  #height = null
  #snap = null // one of `zones`
  #tucked = false
  #closing = false
  #opened = false
  #drag = null // the pointer that is dragging, and where it holds the window
  #swingTimer
  #title = ''
  #titleElem
  #handle
  #fillButton

  constructor() {
    super()

    this.attachShadow({ mode: 'open' })
    this.shadowRoot.adoptedStyleSheets = [controls, windowSheet]
    this.shadowRoot.append(htmlTemplate.content.cloneNode(true))

    const find = (selector) => this.shadowRoot.querySelector(selector)
    this._contentElem = find('.content')
    this._iconElem = find('.icon app-icon')
    this._iconElem.setAttribute('img', this.localName)
    this.#titleElem = find('.title h3')
    this.#handle = find('.title')
    this.#fillButton = find('.fill')

    this.addEventListener('pointerdown', () => raiseWindow(this))
    // keyboard focus moving into a window brings it to the front as well
    this.addEventListener('focusin', () => raiseWindow(this))
    find('.close').addEventListener('click', () => this.destroy())
    find('.tuck').addEventListener('click', () => this.tuck())
    this.#fillButton.addEventListener('click', () => this.toggleFill())

    this.#setupDragging()
    this.#setupResizing()
    this.#setupKeyboard()
  }

  /**
   * Set the title of the window
   * @param {string} title
   */
  setTitle(title) {
    this.#title = title
    this.#titleElem.textContent = title
    this.#handle.ariaLabel = title
    if (this.#opened) {
      this.ariaLabel = title
      windowsChanged() // its tab shows the title too
    }
  }

  /** @returns {string} */
  get heading() {
    return this.#title
  }

  /** @returns {string} the app, e.g. 'notes' */
  get app() {
    return this.localName.replace(/-app$/, '')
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
   * Set up the window when it is added to the page.
   * Custom elements (v1) must not gain attributes in their constructor, so
   * everything touching the host's style, class or attributes happens here.
   */
  connectedCallback() {
    if (!this.#opened) {
      this.#opened = true
      this.role = 'dialog'
      this.ariaLabel = this.#title
      this.hidden = this.#tucked
      this.style.setProperty('--stock', `var(--stock-${this.app})`)
      this.classList.add('opening')
    }
    addWindow(this)
    saveWindows(this.localName)
  }

  /**
   * Focus the sheet, so Tab continues inside the window. A tabindex of -1 on
   * the element itself would make Tab skip everything in it.
   * @param {FocusOptions} [options] - passed on to the sheet
   */
  focus(options) {
    this.shadowRoot.querySelector('.sheet').focus(options)
  }

  disconnectedCallback() {
    removeWindow(this)
    saveWindows(this.localName)
  }

  attributeChangedCallback(name, oldValue, value) {
    if (name === 'x') this.moveTo(Number(value), this.#y)
    if (name === 'y') this.moveTo(this.#x, Number(value))
  }

  /** What is saved about the window; the sizes only if it was changed */
  get state() {
    const { view } = this
    return {
      x: this.#x,
      y: this.#y,
      ...(this.#width && { width: this.#width, height: this.#height }),
      ...(this.#snap && { snap: this.#snap }),
      ...(this.#tucked && { tucked: true }),
      ...(view && { view })
    }
  }

  set state({ x, y, width = null, height = null, snap = null, tucked, view }) {
    this.#x = x
    this.#y = y
    this.#width = width
    this.#height = height
    this.#snap = snap
    this.#tucked = Boolean(tucked)
    if (view) this.view = view
    this.layout()
  }

  /**
   * What the window shows, for apps that go on where they were after a
   * reload. Subclasses return something that can be saved as JSON, call
   * `_saveView()` when it changes, and check what they get back: it comes
   * from the browser's storage.
   */
  get view() {
    return null
  }

  set view(view) {}

  _saveView() {
    if (this.isConnected) saveWindows(this.localName)
  }

  /** @returns {boolean} tucked away behind the ruler */
  get tucked() {
    return this.#tucked
  }

  /** @returns {Rect} where the window is on the page right now */
  get rect() {
    return {
      x: this.offsetLeft,
      y: this.offsetTop,
      width: this.offsetWidth,
      height: this.offsetHeight
    }
  }

  /**
   * Move the window
   * @param {number} x - px from the left of the page
   * @param {number} y - px from the top of the page
   */
  moveTo(x, y) {
    this.#x = x
    this.#y = y
    this.layout()
  }

  /**
   * Show the window where it belongs, or as near as the browser window
   * allows. Its own position stays as it was, so a window pushed aside by a
   * small browser window moves back when there is room again.
   */
  layout() {
    const { style } = this
    if (!this.isConnected) {
      style.left = `${this.#x}px`
      style.top = `${this.#y}px`
      return
    }

    const area = workArea()
    const fixed = isCompact() ? area : this.#snap && zoneRect(this.#snap)
    const width =
      fixed?.width ?? (this.#width && Math.min(this.#width, area.width))
    const height =
      fixed?.height ?? (this.#height && Math.min(this.#height, area.height))
    style.width = width ? `${width}px` : ''
    style.height = height ? `${height}px` : ''
    this.classList.toggle('sized', Boolean(height))
    this.classList.toggle('filled', isCompact() || this.#snap === 'fill')

    const [x, y] = fixed ? [area.x, area.y] : this.#inReach(this.#x, this.#y)
    style.left = `${fixed?.x ?? x}px`
    style.top = `${fixed?.y ?? y}px`

    const label = this.#snap ? 'Put back' : 'Fill the mat'
    this.#fillButton.ariaLabel = label
    this.#fillButton.title = label
    this.#fillButton.firstElementChild.setAttribute(
      'img',
      this.#snap ? 'restore' : 'fill'
    )
  }

  /**
   * Limit a position so part of the title bar stays on screen and the window
   * can always be grabbed again
   * @returns {number[]} [x, y]
   */
  #inReach(x, y) {
    const visible = 140 // px of the window kept on screen horizontally
    const page = pageSize()
    return [
      clamp(x, visible - this.offsetWidth, page.width - visible),
      clamp(y, 0, Math.max(0, page.height - 132)) // above the dock
    ]
  }

  /**
   * Move a newly opened window so all of it is in view, above the dock
   */
  fitOnScreen() {
    const area = workArea()
    this.moveTo(
      wrap(this.#x, area.x, area.x + area.width - this.offsetWidth),
      wrap(this.#y, area.y, area.y + area.height - this.offsetHeight)
    )
    saveWindows(this.localName)
  }

  /**
   * Change where the window is, and let it glide there
   * @param {() => void} change
   */
  #glide(change) {
    const box = () => {
      const { x, y, width, height } = this.rect
      return {
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`
      }
    }
    const from = box()
    change()
    this.layout()
    saveWindows(this.localName)
    if (!motionReduced())
      this.animate([from, box()], {
        duration: Config.animationDuration,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
      })
  }

  /**
   * Snap the window to a part of the mat
   * @param {string|null} zone - one of `zones`; null puts it back
   */
  snapTo(zone) {
    this.#glide(() => {
      this.#snap = zone
    })
  }

  /** Fill the mat, or put a snapped window back where it was */
  toggleFill() {
    if (!isCompact()) this.snapTo(this.#snap ? null : 'fill')
  }

  /**
   * Fly between the window and its tab behind the ruler
   * @param {DOMRect} tab
   * @returns {Animation}
   */
  #fly(tab, options) {
    const own = this.getBoundingClientRect()
    const x = tab.x + tab.width / 2 - (own.x + own.width / 2)
    const y = tab.y - own.y
    return this.animate(
      [
        { transformOrigin: 'top', transform: 'none', opacity: 1 },
        {
          transformOrigin: 'top',
          transform: `translate(${x}px, ${y}px) scale(${tab.width / own.width}, 0.12)`,
          opacity: 0.5
        }
      ],
      {
        duration: motionReduced() ? 1 : Config.animationDuration * 1.3,
        easing: 'cubic-bezier(0.4, 0, 0.3, 1)',
        ...options
      }
    )
  }

  /**
   * Tuck the window away behind the ruler, leaving only its tab
   */
  async tuck() {
    if (this.#tucked || this.#closing) return
    const hadFocus = this.matches(':focus-within')
    this.#tucked = true
    this.inert = true
    windowsChanged()
    saveWindows(this.localName)

    const tab = tabs.get(this)
    if (hadFocus) (activeWindow() ?? tab)?.focus({ preventScroll: true })
    if (tab) await this.#fly(tab.getBoundingClientRect()).finished
    if (this.#tucked) this.hidden = true
  }

  /**
   * Bring the window to the front, from behind the ruler if it is there
   */
  show() {
    const tab = tabs.get(this)?.getBoundingClientRect()
    if (this.#tucked) {
      this.#tucked = false
      this.inert = false
      this.hidden = false
      windowsChanged()
      saveWindows(this.localName)
      if (tab?.width) this.#fly(tab, { direction: 'reverse' })
    }
    raiseWindow(this)
    this.focus({ preventScroll: true })
  }

  /**
   * Close the window: the sheet is picked up from the mat
   */
  destroy() {
    if (this.#closing) return
    this.#closing = true
    const hadFocus = this.matches(':focus-within')
    this.classList.remove('opening', 'focused')
    this.classList.add('closing')
    this.inert = true
    removeWindow(this)
    saveWindows(this.localName)
    setTimeout(() => this.remove(), Config.animationDuration)

    // the window below takes over, or else the app's icon
    if (!hadFocus) return
    if (activeWindow()) activeWindow().focus({ preventScroll: true })
    else this.dispatchEvent(new Event('last-window-closed', { bubbles: true }))
  }

  /**
   * Drag the window by its title bar. Pointer events give the mouse and
   * every finger their own pointerId, so several windows can be dragged at
   * the same time.
   */
  #setupDragging() {
    const handle = this.#handle

    handle.addEventListener('pointerdown', (event) => {
      // one pointer per window: ignore extra fingers and non-primary buttons
      if (this.#drag || event.button !== 0 || isCompact()) return

      this.#drag = {
        pointerId: event.pointerId,
        offsetX: event.clientX - this.offsetLeft,
        offsetY: event.clientY - this.offsetTop,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        origin: { x: this.#x, y: this.#y },
        zone: null
      }
      // keep receiving this pointer's events even when it leaves the window
      handle.setPointerCapture(event.pointerId)
      this.classList.add('held')
      this.#grip(event)
    })

    handle.addEventListener('pointermove', (event) => {
      const drag = this.#drag
      if (event.pointerId !== drag?.pointerId) return

      const { clientX, clientY } = event
      if (this.#snap) {
        const moved = Math.hypot(clientX - drag.startX, clientY - drag.startY)
        if (moved < dragThreshold) return
        // comes loose at its own size, still held at the same spot
        const across = drag.offsetX / this.offsetWidth
        this.#snap = null
        this.layout()
        drag.offsetX = across * this.offsetWidth
      }

      const x = Math.round(clientX - drag.offsetX)
      const y = Math.round(clientY - drag.offsetY)
      const { width, height } = this.rect
      const others = recentWindows()
        .filter((win) => win !== this && !win.tucked)
        .map((win) => win.rect)
      this.moveTo(...this.#inReach(...magnet({ x, y, width, height }, others)))

      drag.zone = zoneAt(clientX, clientY)
      showCut(drag.zone && zoneRect(drag.zone))
      showExtent(this)
      this.#grip(event)
      this.#swing(clientX - drag.lastX)
      drag.lastX = clientX
    })

    const dragEnd = (event) => {
      const drag = this.#drag
      if (event.pointerId !== drag?.pointerId) return

      this.#drag = null
      this.classList.remove('held')
      this.#swing(0)
      showCut(null)
      showExtent(null)
      if (drag.zone && event.type === 'pointerup') {
        // putting it back later returns it to where the drag started
        this.#glide(() => {
          this.#x = drag.origin.x
          this.#y = drag.origin.y
          this.#snap = drag.zone
        })
      } else saveWindows(this.localName)
    }
    handle.addEventListener('pointerup', dragEnd)
    handle.addEventListener('pointercancel', dragEnd)
    handle.addEventListener('dblclick', () => this.toggleFill())
  }

  /**
   * Where the window is held: the sheet swings around that point
   * @param {PointerEvent} event
   */
  #grip(event) {
    this.style.setProperty('--grip-x', `${event.clientX - this.offsetLeft}px`)
    this.style.setProperty('--grip-y', `${event.clientY - this.offsetTop}px`)
  }

  #swing(speed) {
    clearTimeout(this.#swingTimer)
    const angle = clamp(speed * 0.12, -maxSwing, maxSwing)
    this.style.setProperty('--swing', `${angle.toFixed(2)}deg`)
    if (angle) this.#swingTimer = setTimeout(() => this.#swing(0), 80)
  }

  /**
   * Resize the window by its right or bottom edge, or its folded corner
   */
  #setupResizing() {
    for (const grip of this.shadowRoot.querySelectorAll('[data-resize]')) {
      let start = null

      grip.addEventListener('pointerdown', (event) => {
        if (start || event.button !== 0 || isCompact()) return
        const { width, height } = this.rect
        start = { id: event.pointerId, width, height, event }
        grip.setPointerCapture(event.pointerId)
        this.classList.add('resizing')
      })
      grip.addEventListener('pointermove', (event) => {
        if (event.pointerId !== start?.id) return
        const byX = event.clientX - start.event.clientX
        const byY = event.clientY - start.event.clientY
        this.#resizeTo(
          start.width + (grip.dataset.resize.includes('x') ? byX : 0),
          start.height + (grip.dataset.resize.includes('y') ? byY : 0)
        )
        showExtent(this)
      })
      const end = (event) => {
        if (event.pointerId !== start?.id) return
        start = null
        this.classList.remove('resizing')
        showExtent(null)
        saveWindows(this.localName)
      }
      grip.addEventListener('pointerup', end)
      grip.addEventListener('pointercancel', end)
    }
  }

  /** Give the window a size of its own, starting from where it is now */
  #resizeTo(width, height) {
    const { x, y } = this.rect
    const area = workArea()
    this.#x = x
    this.#y = y
    this.#snap = null
    this.#width = Math.round(clamp(width, minWidth, area.width))
    this.#height = Math.round(clamp(height, minHeight, area.height))
    this.layout()
  }

  /**
   * With the title bar focused, arrow keys do what dragging does: move half a
   * square, or snap when the window is already against the edge
   */
  #setupKeyboard() {
    const directions = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    }

    this.#handle.addEventListener('keydown', (event) => {
      if (isCompact() || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        this.toggleFill()
        return
      }
      const direction = directions[event.key]
      if (!direction) return
      event.preventDefault()

      const [byX, byY] = direction.map((d) => (d * square) / 2)
      const { x, y, width, height } = this.rect
      if (event.shiftKey) {
        this.#resizeTo(width + byX, height + byY)
        saveWindows(this.localName)
        return
      }

      if (this.#snap) {
        const zone = zoneSteps[this.#snap][event.key]
        if (zone !== undefined) this.snapTo(zone)
        return
      }
      const area = workArea()
      if (byX < 0 && x <= area.x) return this.snapTo('left')
      if (byX > 0 && x + width >= area.x + area.width)
        return this.snapTo('right')
      if (byY < 0 && y <= area.y) return this.snapTo('fill')

      const limit = (start, by, size, areaStart, areaSize) =>
        by < 0
          ? Math.max(Math.min(start, areaStart), start + by)
          : Math.min(Math.max(start, areaStart + areaSize - size), start + by)
      this.moveTo(
        byX ? limit(x, byX, width, area.x, area.width) : x,
        byY ? limit(y, byY, height, area.y, area.height) : y
      )
      saveWindows(this.localName)
    })
  }
}

// register element
customElements.define('app-window', AppWindow)
