/**
 * Tangram: lay seven pieces of card so they fill a figure. Pieces are dragged,
 * tapped to turn, or moved with the keyboard, and always land on the grid. A
 * finished figure can be left on the mat.
 */
import tangramCss from '../css/components/tangram.css?inline'
import AppWindow from './appwindow.js'
import htmlTemplate from './tangram.html.js'
import storage from './storage.js'
import { addTo, motionReduced, stylesheet } from './helpers.js'
import { isOnMat, toggleOnMat } from './mat-figures.js'
import {
  figureNamed,
  figures,
  figureSvg,
  flippable,
  hint,
  isLaid,
  outline,
  pieces,
  snap,
  trayPlaces
} from './tangram-shapes.js'

const sheet = stylesheet(tangramCss)
const storageKey = 'tangram'
const tapDistance = 5 // px the pointer can move and still tap

/** The part of the table that has to be in view, in units */
const wide = { x: -4.9, y: -5.2, width: 15.4, height: 10.4 }
const tall = { x: -4.9, y: -5.1, width: 9.8, height: 15.4 }

const help = 'Drag a piece to move it, tap it to turn it.'

const svgElement = (type, parent, className) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', type)
  if (className) element.classList.add(className)
  parent.append(element)
  return element
}

/** A saved place, or null for a piece that is still in the tray */
const readPlace = (saved, i) => {
  if (!Array.isArray(saved)) return null
  const [x, y, turn, flip] = saved
  if (![x, y, turn].every(Number.isFinite)) return null
  if (Math.abs(x) > 20 || Math.abs(y) > 20) return null
  return {
    x,
    y,
    turn: Math.round(turn) % 8,
    flip: i === flippable && flip === true
  }
}

const isRecord = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** Which figures are finished, and how far the others are */
const load = () => {
  const saved = storage.getJSON(storageKey)
  const { latest, solved, tables } = isRecord(saved) ? saved : {}
  return {
    latest: figureNamed(latest)?.name ?? figures[0].name,
    solved: Array.isArray(solved) ? solved.filter(figureNamed) : [],
    tables: isRecord(tables) ? tables : {}
  }
}

const round = (n) => Math.round(n * 1000) / 1000

export default class TangramApp extends AppWindow {
  #figure
  #places = [] // of each piece; null while it is in the tray
  #selected = null // the piece that "Turn" and "Flip" are for
  #isLaid = false
  #isWide = true
  #view = wide // what the board shows, in units
  #unit = 40 // px
  #board
  #elements
  #status
  #buttons
  #thumbs = new Map()
  #resizes

  constructor() {
    super()

    this._addStyles(sheet)
    this._contentElem.append(htmlTemplate.content.cloneNode(true))
    this.setTitle('Tangram')

    const find = (selector) => this._contentElem.querySelector(selector)
    this.#board = find('.board')
    this.#status = find('.status')
    this.#buttons = Object.fromEntries(
      [...find('.actions').children].map((button) => [button.name, button])
    )
    const { next, leave, turn, flip, restart } = this.#buttons
    turn.addEventListener('click', () => this.#turn(this.#selected))
    flip.addEventListener('click', () => this.#flip(this.#selected))
    this.#buttons.hint.addEventListener('click', () => this.#hint())
    restart.addEventListener('click', () => this.#restart())
    next.addEventListener('click', () => this.#next())
    leave.addEventListener('click', () => this.#leave())

    this.#elements = pieces.map((_, i) => this.#createPiece(i))
    this.#createThumbs(find('.figures'))
    this.#open(load().latest)

    this.#resizes = new ResizeObserver(() => this.#fit())
  }

  connectedCallback() {
    super.connectedCallback()
    this.#resizes.observe(this.#board)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    this.#resizes.disconnect()
  }

  /** The figure on the table, so each window goes on with its own */
  get view() {
    return this.#figure?.name
  }

  set view(name) {
    if (figureNamed(name)) this.#open(name)
  }

  /**
   * Put a figure on the table, with the pieces where they were left
   * @param {string} name
   */
  #open(name) {
    const { tables } = load()
    const table = Array.isArray(tables[name]) ? tables[name] : []
    this.#figure = figureNamed(name)
    this.#places = pieces.map((_, i) => readPlace(table[i], i))
    this.#board
      .querySelector('.figure')
      .setAttribute('d', outline(this.#figure.solution))
    this.#isLaid = this.#check()
    this.#setStatus(this.#isLaid ? this.#praise() : help)
    this.#selected = null
    for (const piece of this.#elements) piece.middle = null
    this.#draw()
    this.#showProgress()
    this._saveView()
  }

  #check() {
    return !this.#places.includes(null) && isLaid(this.#figure, this.#places)
  }

  #praise() {
    return `That’s the ${this.#figure.name}.`
  }

  #setStatus(text) {
    this.#status.textContent = text
  }

  /** Save the table, and see if the figure is finished */
  #changed() {
    const { solved, tables } = load()
    const { name } = this.#figure
    const wasLaid = this.#isLaid
    this.#isLaid = this.#check()
    storage.setJSON(storageKey, {
      latest: name,
      solved:
        this.#isLaid && !solved.includes(name) ? [...solved, name] : solved,
      tables: {
        ...tables,
        [name]: this.#places.map(
          (place) =>
            place && [
              round(place.x),
              round(place.y),
              place.turn % 8,
              place.flip
            ]
        )
      }
    })
    this.#draw()
    if (this.#isLaid === wasLaid) return

    this.#setStatus(this.#isLaid ? this.#praise() : help)
    const hadFocus = this._contentElem.querySelector('.actions :focus')
    this.#showProgress()
    if (!this.#isLaid) return
    this.#celebrate()
    if (hadFocus) this.#buttons.next.focus()
  }

  /** The buttons for a figure that is finished, or isn't, and the thumbnails */
  #showProgress() {
    const { next, leave, turn, flip, hint: hintButton } = this.#buttons
    const { solved } = load()
    const { name } = this.#figure
    this.#board.classList.toggle('laid', this.#isLaid)
    for (const button of [next, leave])
      button.classList.toggle('hidden', !this.#isLaid)
    for (const button of [turn, flip, hintButton])
      button.classList.toggle('hidden', this.#isLaid)
    leave.textContent = isOnMat(name) ? 'Take off the mat' : 'Leave on the mat'

    // the figures are black until they are finished, then in color
    for (const figure of figures) {
      const thumb = this.#thumbs.get(figure.name)
      const isSolved = solved.includes(figure.name)
      thumb.firstChild.innerHTML = isSolved
        ? figureSvg(figure)
        : `<path class="figure" d="${outline(figure.solution)}"/>`
      thumb.ariaPressed = figure.name === name
      thumb.ariaLabel = isSolved ? `${figure.name}, finished` : figure.name
    }
  }

  #createThumbs(parent) {
    for (const figure of figures) {
      const thumb = addTo(parent, 'button', '', 'thumb')
      thumb.type = 'button'
      thumb.title = figure.name[0].toUpperCase() + figure.name.slice(1)
      const svg = svgElement('svg', thumb)
      svg.setAttribute('viewBox', '-4.5 -5 9 10')
      thumb.addEventListener('click', () => this.#open(figure.name))
      this.#thumbs.set(figure.name, thumb)
    }
  }

  // --- the pieces ---

  #createPiece(i) {
    const { name, color } = pieces[i]
    const element = svgElement(
      'g',
      this.#board.querySelector('.pieces'),
      'piece'
    )
    element.setAttribute('tabindex', '0')
    element.setAttribute('role', 'button')
    element.setAttribute('aria-roledescription', 'piece')
    element.setAttribute(
      'aria-description',
      `Arrow keys move, Enter turns${i === flippable ? ', F flips' : ''}`
    )
    const turned = svgElement('g', element, 'turned')
    const shape = svgElement('path', turned, color)
    const alone = pieces.map((_, other) =>
      other === i ? { x: 0, y: 0, turn: 0, flip: false } : null
    )
    shape.setAttribute('d', outline(alone))

    element.addEventListener('focus', () => this.#select(i))
    element.addEventListener('keydown', (event) => this.#keydown(event, i))
    this.#setupDragging(element, i)
    return { element, turned, name, angle: 0 }
  }

  #select(i) {
    this.#selected = i
    this.#buttons.turn.disabled = i === null
    this.#buttons.flip.disabled = i !== flippable
    this.#elements.forEach(({ element }, other) =>
      element.classList.toggle('selected', other === i)
    )
  }

  /** Where a piece is on the table: laid somewhere, or in the tray */
  #placeOf(i) {
    return this.#places[i] ?? trayPlaces(this.#isWide)[i]
  }

  /** Show every piece where it is */
  #draw() {
    this.#elements.forEach((_, i) => this.#drawPiece(i, this.#placeOf(i)))
    this.#select(this.#selected)
  }

  #drawPiece(i, place) {
    const piece = this.#elements[i]
    const { x, y } = this.#inView(place)
    piece.element.style.transform = `translate(${x}px, ${y}px)`
    // go on turning the same way round, instead of back from 315 to 0 degrees
    const by = (((place.turn * 45 - piece.angle) % 360) + 540) % 360
    piece.angle += by - 180
    const side = place.flip ? -1 : 1
    piece.turned.style.transform = `rotate(${piece.angle}deg) scaleX(${side})`
    const angle = (((place.turn * 45) % 360) + 360) % 360
    piece.element.setAttribute(
      'aria-label',
      `${piece.name}, turned ${angle} degrees${place.flip ? ', flipped' : ''}`
    )
  }

  /** Keep the middle of a piece on the part of the table that shows */
  #inView({ x, y }) {
    const view = this.#view
    const clamp = (n, from, size) =>
      Math.max(from + 0.7, Math.min(n, from + size - 0.7))
    return {
      x: clamp(x, view.x, view.width),
      y: clamp(y, view.y, view.height)
    }
  }

  /** Lay a piece down at the nearest place on the grid */
  #lay(i, place) {
    this.#places[i] = snap(i, { ...place, ...this.#inView(place) })
    this.#changed()
  }

  #turn(i, by = 1) {
    const place = this.#placeOf(i)
    // around the same point every time: eight turns end where they started
    const middle = this.#elements[i].middle ?? { x: place.x, y: place.y }
    this.#lay(i, { ...place, ...middle, turn: place.turn + by })
    this.#elements[i].middle = middle
  }

  #flip(i) {
    if (i !== flippable) return
    const place = this.#placeOf(i)
    this.#lay(i, { ...place, flip: !place.flip })
  }

  #move(i, byX, byY) {
    const place = this.#placeOf(i)
    this.#elements[i].middle = null
    this.#lay(i, { ...place, x: place.x + byX, y: place.y + byY })
  }

  #keydown(event, i) {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    const steps = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    }
    const key = event.key.toLowerCase()
    if (steps[event.key]) this.#move(i, ...steps[event.key])
    else if (key === 'enter' || key === ' ' || key === 'r')
      this.#turn(i, event.shiftKey ? -1 : 1)
    else if (key === 'f') this.#flip(i)
    else return
    event.preventDefault()
  }

  #setupDragging(element, i) {
    let drag = null

    element.addEventListener('pointerdown', (event) => {
      if (drag || event.button !== 0) return
      const { x, y } = this.#inView(this.#placeOf(i))
      drag = { id: event.pointerId, event, from: { x, y }, moved: false }
      // on top of the others from now on
      if (element.nextSibling) element.parentNode.append(element)
      element.focus({ preventScroll: true })
      element.setPointerCapture(event.pointerId)
    })
    const placeAt = (event) => ({
      ...this.#placeOf(i),
      x: drag.from.x + (event.clientX - drag.event.clientX) / this.#unit,
      y: drag.from.y + (event.clientY - drag.event.clientY) / this.#unit
    })
    element.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.id) return
      const [byX, byY] = [
        event.clientX - drag.event.clientX,
        event.clientY - drag.event.clientY
      ]
      drag.moved ||= Math.hypot(byX, byY) > tapDistance
      if (!drag.moved) return
      element.classList.add('held')
      this.#drawPiece(i, placeAt(event))
    })
    const end = (event) => {
      if (event.pointerId !== drag?.id) return
      const { moved } = drag
      const place = placeAt(event)
      drag = null
      element.classList.remove('held')
      if (event.type !== 'pointerup') this.#draw()
      else if (moved) {
        this.#elements[i].middle = null
        this.#lay(i, place)
      } else this.#turn(i)
    }
    element.addEventListener('pointerup', end)
    element.addEventListener('pointercancel', end)
  }

  // --- the buttons ---

  #hint() {
    const places = pieces.map((_, i) => this.#placeOf(i))
    const step = hint(this.#figure, places)
    if (!step) return
    this.#elements[step.index].middle = null
    this.#places[step.index] = { ...step.place }
    this.#select(step.index)
    this.#setStatus(`${pieces[step.index].name}: here is one place for it.`)
    this.#changed()
  }

  #restart() {
    this.#places = pieces.map(() => null)
    for (const piece of this.#elements) piece.middle = null
    this.#setStatus(help)
    this.#changed()
  }

  /** Go on with the first figure that isn't finished yet, from here on */
  #next() {
    const { solved } = load()
    const at = figures.indexOf(this.#figure)
    const inOrder = [...figures.slice(at + 1), ...figures.slice(0, at)]
    const next =
      inOrder.find(({ name }) => !solved.includes(name)) ?? inOrder[0]
    this.#open(next.name)
    this.#elements[0].element.focus({ preventScroll: true })
  }

  #leave() {
    const { name } = this.#figure
    toggleOnMat(name)
    this.#showProgress()
    this.#setStatus(
      isOnMat(name)
        ? `The ${name} lies on the mat now, under the sheets.`
        : `The ${name} is off the mat again.`
    )
  }

  /** The figure takes a little jump, piece by piece */
  #celebrate() {
    if (motionReduced()) return
    const byHeight = this.#places
      .map(({ x, y }, i) => ({ i, at: x + y / 2 }))
      .sort((a, b) => a.at - b.at)
    byHeight.forEach(({ i }, order) =>
      this.#elements[i].turned.firstChild.animate(
        [
          { scale: 1 },
          { scale: 1.12, offset: 0.35, easing: 'ease-in' },
          { scale: 1 }
        ],
        { duration: 380, delay: 160 + order * 70, easing: 'ease-out' }
      )
    )
  }

  /** Show all of the table, whatever the size of the window */
  #fit() {
    const { clientWidth, clientHeight } = this.#board
    if (!clientWidth || !clientHeight) return // tucked away

    this.#isWide = clientWidth / clientHeight > 1
    const base = this.#isWide ? wide : tall
    this.#unit = Math.min(clientWidth / base.width, clientHeight / base.height)
    const [width, height] = [clientWidth, clientHeight].map(
      (size) => size / this.#unit
    )
    this.#view = {
      x: base.x - (width - base.width) / 2,
      y: base.y - (height - base.height) / 2,
      width,
      height
    }
    const { x, y } = this.#view
    this.#board.setAttribute('viewBox', `${x} ${y} ${width} ${height}`)
    const grid = this.#board.querySelector('.grid')
    for (const [name, value] of Object.entries(this.#view))
      grid.setAttribute(name, value)
    this.#board.classList.add('still')
    this.#draw()
    this.#board.getBoundingClientRect() // (so they are drawn like this once)
    this.#board.classList.remove('still')
  }
}

// register element
customElements.define('tangram-app', TangramApp)
