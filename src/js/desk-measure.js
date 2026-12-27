/**
 * A clear acrylic ruler that measures anything on the desk. It lies on top of
 * the windows: pull its ends to where you want to measure from and to, and
 * read the length and the angle. Not a window: there is one, and it is either
 * out on the desk or put away.
 */
import measureCss from '../css/components/measure.css?inline'
import './app-icon.js'
import { edge, margin, pageSize, square } from './desk.js'
import { stylesheet, template } from './helpers.js'
import storage from './storage.js'
import { controls } from './styles.js'
import { activeWindow, isCompact, recentWindows } from './windows.js'

const sheet = stylesheet(measureCss)
const key = 'measure'
const overhang = 26 // px of acrylic past both ends
const breadth = 48 // px across
const radius = 82 // of the protractor
const pull = 7 // how close the edge of a window has to be
const gridPull = 4 // the same for the lines of the mat
const anglePull = 1.2 // degrees
const maxSize = 10_000 // px; anything further away is damaged data

const degrees = (radians) => (radians * 180) / Math.PI
const radians = (angle) => (angle * Math.PI) / 180
const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

const isPoint = (point) =>
  Array.isArray(point) &&
  point.length === 2 &&
  point.every((n) => Number.isFinite(n) && Math.abs(n) < maxSize)

/** Where it lies the first time: at 30 degrees, where there is room for it */
const firstPlace = () => {
  const { width, height } = pageSize()
  const length = Math.min(square * 8, width - square * 3)
  const from = [
    square * (isCompact() ? 2 : 4),
    Math.round((height * 0.6) / square) * square
  ]
  const [cos, sin] = [Math.cos(radians(30)), Math.sin(radians(30))]
  return {
    from,
    to: [Math.round(from[0] + length * cos), Math.round(from[1] - length * sin)]
  }
}

/** @returns {{out: boolean, from: number[], to: number[]}} */
const load = () => {
  const { out, from, to } = storage.getJSON(key) ?? {}
  return {
    out: out === true,
    ...(isPoint(from) && isPoint(to) ? { from, to } : firstPlace())
  }
}

export const isMeasuring = () => load().out

let ruler = null // the <desk-measure> on the page

/** Take the ruler out, or put it away; it remembers where it was */
export const toggleMeasure = () => {
  const saved = load()
  storage.setJSON(key, { ...saved, out: !saved.out })
  storage.announce(key)
  if (!saved.out) ruler?.focus()
}

/** The nearest of some lines, if it is close enough to pull */
const nearest = (value, lines, within) =>
  lines
    .map((line) => ({ line, by: Math.abs(line - value) }))
    .filter(({ by }) => by <= within)
    .sort((a, b) => a.by - b.by)[0]?.line

/**
 * Pull a point to the edges of the windows, and to the lines of the mat
 * @param {number[]} point
 * @returns {number[]|null} null if there is nothing close by
 */
const snapPoint = ([x, y]) => {
  const windows = isCompact()
    ? [activeWindow()].filter(Boolean)
    : recentWindows().filter((win) => !win.tucked)
  const linesX = []
  const linesY = []
  for (const { rect } of windows) {
    const [right, bottom] = [rect.x + rect.width, rect.y + rect.height]
    if (y > rect.y - pull && y < bottom + pull) linesX.push(rect.x, right)
    if (x > rect.x - pull && x < right + pull) linesY.push(rect.y, bottom)
  }
  const onGrid = (value) =>
    nearest(value, [Math.round(value / square) * square], gridPull)

  const snappedX = nearest(x, linesX, pull) ?? onGrid(x)
  const snappedY = nearest(y, linesY, pull) ?? onGrid(y)
  if (snappedX === undefined && snappedY === undefined) return null
  return [snappedX ?? x, snappedY ?? y]
}

/** Pull the ruler to a multiple of 15 degrees */
const snapAngle = ([fromX, fromY], [toX, toY]) => {
  const angle = degrees(Math.atan2(toY - fromY, toX - fromX))
  const even = Math.round(angle / 15) * 15
  if (Math.abs(angle - even) > anglePull) return [toX, toY]
  const length = Math.hypot(toX - fromX, toY - fromY)
  return [
    fromX + length * Math.cos(radians(even)),
    fromY + length * Math.sin(radians(even))
  ]
}

/** The marks on the rim of the protractor: longer every 30 and 90 degrees */
const rim = Array.from({ length: 36 }, (_, i) => {
  const angle = radians(i * 10)
  const long = i % 9 === 0 ? 16 : i % 3 === 0 ? 11 : 6
  const at = (r) =>
    `${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`
  return `M${at(radius)}L${at(radius - long)}`
}).join('')

export default class DeskMeasure extends HTMLElement {
  #from = [0, 0]
  #to = [0, 0]
  #tool
  #strip
  #numbers
  #reading
  #unsubscribe

  constructor() {
    super()

    this.attachShadow({ mode: 'open' })
    this.shadowRoot.adoptedStyleSheets = [controls, sheet]
    this.shadowRoot.append(
      template(/* html */ `
        <div class="tool" role="group" aria-label="Ruler on the desk" hidden>
          <svg class="drawing">
            <g class="protractor">
              <circle class="acrylic" r="${radius}"/>
              <path class="marks" d="${rim}"/>
            </g>
            <g class="strip" tabindex="0" role="button" aria-label="Ruler" aria-description="Arrow keys move it, with Shift ten times as far. R turns it.">
              <rect class="acrylic" x="${-overhang}" height="${breadth}" rx="2"/>
              <path class="half"/>
              <path class="marks"/>
              <g class="numbers"></g>
              <path class="shine"/>
            </g>
            <g class="angle">
              <path class="sweep"/>
              <path class="level" d="M0 0H${radius}"/>
            </g>
          </svg>
          <button class="end" name="from" type="button" aria-label="Start of the ruler" aria-description="Arrow keys move it, with Shift ten times as far"></button>
          <button class="end" name="to" type="button" aria-label="End of the ruler" aria-description="Arrow keys move it, with Shift ten times as far"></button>
          <div class="reading">
            <p role="status"><strong></strong> <span></span></p>
            <button class="away" type="button" aria-label="Put the ruler away" title="Put away">
              <app-icon img="close"></app-icon>
            </button>
          </div>
        </div>
      `).content
    )
    const find = (selector) => this.shadowRoot.querySelector(selector)
    this.#tool = find('.tool')
    this.#strip = find('.strip')
    this.#numbers = find('.numbers')
    this.#reading = find('.reading')

    find('.away').addEventListener('click', () => this.#putAway())
    this.#tool.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.#putAway()
    })

    this.#setupGrip(find('[name="from"]'), (x, y) => {
      this.#from = snapPoint([x, y]) ?? [x, y]
    })
    this.#setupGrip(find('[name="to"]'), (x, y) => {
      this.#to = snapPoint([x, y]) ?? snapAngle(this.#from, [x, y])
    })
    this.#setupGrip(this.#strip, (x, y) => {
      const [byX, byY] = [
        this.#to[0] - this.#from[0],
        this.#to[1] - this.#from[1]
      ]
      // both ends stay on the page, so it keeps its length
      const { width, height } = pageSize()
      this.#from = [
        clamp(x, Math.max(0, -byX), Math.min(width, width - byX)),
        clamp(y, Math.max(0, -byY), Math.min(height, height - byY))
      ]
      this.#to = [this.#from[0] + byX, this.#from[1] + byY]
    })
  }

  connectedCallback() {
    ruler = this
    this.#show()
    window.addEventListener('resize', this.#draw)
    this.#unsubscribe ??= storage.subscribe(({ key: changed }) => {
      if (changed === key) this.#show()
    })
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this.#draw)
    this.#unsubscribe?.()
    this.#unsubscribe = null
  }

  /** Show what is saved: here, or in another tab */
  #show() {
    const { out, from, to } = load()
    this.#from = from
    this.#to = to
    this.#tool.hidden = !out
    this.#draw()
  }

  /** Get hold of the end you measure to */
  focus() {
    this.shadowRoot.querySelector('[name="to"]').focus()
  }

  #putAway() {
    if (!isMeasuring()) return
    toggleMeasure()
    this.dispatchEvent(
      new CustomEvent('put-away', { bubbles: true, composed: true })
    )
  }

  #save() {
    const [from, to] = [this.#from, this.#to].map((point) =>
      point.map((n) => Math.round(n * 10) / 10)
    )
    storage.setJSON(key, { out: true, from, to })
  }

  /**
   * Drag a part of the ruler, or move it with the arrow keys. Every finger
   * has its own pointer, so both ends can be pulled at once.
   * @param {HTMLElement|SVGElement} grip
   * @param {(x: number, y: number) => void} move - to where its point goes
   */
  #setupGrip(grip, move) {
    const point = () => (grip.name === 'to' ? this.#to : this.#from)
    let drag = null

    grip.addEventListener('pointerdown', (event) => {
      if (drag || event.button !== 0) return
      this.#settle()
      const [x, y] = point()
      drag = {
        id: event.pointerId,
        byX: x - event.clientX,
        byY: y - event.clientY
      }
      grip.setPointerCapture(event.pointerId)
      this.#tool.classList.add('held')
    })
    grip.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.id) return
      move(event.clientX + drag.byX, event.clientY + drag.byY)
      this.#draw()
    })
    const end = (event) => {
      if (event.pointerId !== drag?.id) return
      drag = null
      this.#tool.classList.remove('held')
      this.#save()
    }
    grip.addEventListener('pointerup', end)
    grip.addEventListener('pointercancel', end)

    grip.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return
      const steps = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1]
      }
      const step = steps[event.key]
      if (step) {
        const [byX, byY] = step.map((n) => n * (event.shiftKey ? 10 : 1))
        this.#settle()
        const [x, y] = point().map(Math.round)
        // to the pixel: nothing pulls at it
        if (grip.name === 'from') this.#from = [x + byX, y + byY]
        else if (grip.name === 'to') this.#to = [x + byX, y + byY]
        else move(x + byX, y + byY)
      } else if (event.key.toLowerCase() === 'r' && grip === this.#strip) {
        this.#turn(event.shiftKey ? 15 : -15)
      } else return
      event.preventDefault()
      this.#draw()
      this.#save()
    })
  }

  /** Turn the ruler around its start, to the next multiple of an angle */
  #turn(by) {
    const [fromX, fromY] = this.#from
    const [toX, toY] = this.#to
    const angle = degrees(Math.atan2(toY - fromY, toX - fromX))
    const next = radians((Math.round(angle / by) + 1) * by)
    const length = Math.hypot(toX - fromX, toY - fromY)
    this.#to = [
      fromX + length * Math.cos(next),
      fromY + length * Math.sin(next)
    ]
  }

  /** Go on from where the ends are shown, if the page got smaller */
  #settle() {
    this.#from = this.#inReach(this.#from)
    this.#to = this.#inReach(this.#to)
  }

  /** An end can always be grabbed again, also after the page got smaller */
  #inReach([x, y]) {
    const { width, height } = pageSize()
    return [clamp(x, 0, width), clamp(y, 0, height)]
  }

  #draw = () => {
    if (this.#tool.hidden) return
    const from = this.#inReach(this.#from)
    const to = this.#inReach(this.#to)
    const [byX, byY] = [to[0] - from[0], to[1] - from[1]]
    const length = Math.hypot(byX, byY)
    const angle = degrees(Math.atan2(byY, byX))

    const find = (selector) => this.shadowRoot.querySelector(selector)
    for (const part of ['.protractor', '.angle'])
      find(part).setAttribute('transform', `translate(${from.join(' ')})`)
    this.#strip.setAttribute(
      'transform',
      `translate(${from.join(' ')}) rotate(${angle})`
    )
    for (const [name, [x, y]] of [
      ['from', from],
      ['to', to]
    ])
      find(`[name="${name}"]`).style.translate = `${x}px ${y}px`

    // from the level line to the ruler, the short way round
    const r = radius * 0.56
    const [endX, endY] = [Math.cos(radians(angle)), Math.sin(radians(angle))]
    find('.sweep').setAttribute(
      'd',
      `M0 0H${r}A${r} ${r} 0 0 ${angle > 0 ? 1 : 0} ${endX * r} ${endY * r}z`
    )
    this.#drawStrip(length, Math.abs(angle) > 90)
    this.#read(length, angle, from, to)
  }

  #drawStrip(length, isUpsideDown) {
    const find = (selector) => this.#strip.querySelector(selector)
    const end = length + overhang
    find('.acrylic').setAttribute('width', length + 2 * overhang)
    find('.half').setAttribute('d', `M0 ${square / 2}H${length}`)
    find('.shine').setAttribute(
      'd',
      `M${1 - overhang} ${breadth - 1.5}H${end - 1}`
    )
    const marks = Array.from(
      { length: Math.floor(length / 10) + 1 },
      (_, i) => `M${i * 10} 0V${i % 5 === 0 ? 17 : 7}`
    )
    find('.marks').setAttribute('d', marks.join(''))

    const count = Math.floor(length / square)
    const numbers = this.#numbers
    while (numbers.childElementCount > count) numbers.lastElementChild.remove()
    while (numbers.childElementCount < count) {
      const text = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'text'
      )
      text.textContent = numbers.childElementCount + 1
      numbers.append(text)
    }
    ;[...numbers.children].forEach((text, i) =>
      // never upside down
      text.setAttribute(
        'transform',
        `translate(${(i + 1) * square} 28) rotate(${isUpsideDown ? 180 : 0})`
      )
    )
  }

  /** The label with the reading, next to the middle of the ruler */
  #read(length, angle, from, to) {
    const squares = (length / square).toFixed(1)
    this.#reading.querySelector('strong').textContent =
      `${squares} ${squares === '1.0' ? 'square' : 'squares'}`
    this.#reading.querySelector('span').textContent =
      `${Math.round(length)} px at ${Math.round(Math.abs(angle))}°`

    const { offsetWidth: width, offsetHeight: height } = this.#reading
    const page = pageSize()
    // straight out from the side of the ruler that isn't for measuring
    const [outX, outY] = [-Math.sin(radians(angle)), Math.cos(radians(angle))]
    const away =
      breadth + 10 + (Math.abs(outX) * width + Math.abs(outY) * height) / 2
    const x = (from[0] + to[0]) / 2 + outX * away - width / 2
    const y = (from[1] + to[1]) / 2 + outY * away - height / 2
    this.#reading.style.translate = `${Math.round(
      clamp(x, edge, page.width - margin - width)
    )}px ${Math.round(clamp(y, edge, page.height - margin - height))}px`
  }
}

// register element
customElements.define('desk-measure', DeskMeasure)
