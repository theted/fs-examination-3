/**
 * The cutting mat everything lies on, drawn to the size of the screen: a
 * grid of 50 px squares, rulers along the top and left, and angle lines. Also
 * shows what a drag is doing: the window's extent on the rulers, and a dashed
 * cut line where it would snap to.
 */
import matCss from '../css/components/mat.css?inline'
import { edge, margin, pageSize, square } from './desk.js'
import { showFlakes } from './flakes.js'
import { stylesheet, template } from './helpers.js'
import { showFigures } from './mat-figures.js'

const sheet = stylesheet(matCss)

/** A line of the protractor: from the bottom left corner, up at an angle */
const angleLine = (degrees, x, y, length) => {
  const angle = (degrees * Math.PI) / 180
  const label = 260 // px along the line
  const at = (distance) => [
    x + Math.cos(angle) * distance,
    y - Math.sin(angle) * distance
  ]
  const [endX, endY] = at(length)
  const [labelX, labelY] = at(label)
  return /* html */ `
    <path class="angle" d="M${x} ${y}L${endX.toFixed(1)} ${endY.toFixed(1)}"/>
    <text class="degrees" transform="translate(${labelX.toFixed(1)} ${labelY.toFixed(1)}) rotate(${-degrees})" dy="-5">${degrees}°</text>
  `
}

/**
 * @param {number} width
 * @param {number} height
 * @returns {string} SVG
 */
const drawMat = (width, height) => {
  const right = width - margin
  const bottom = height - margin
  const originY = Math.floor(bottom / square) * square
  const squares = (size) =>
    Array.from({ length: Math.floor((size - 20) / square) }, (_, i) => i + 1)
  const numbers = [
    ...squares(right).map(
      (n) => `<text x="${n * square + 3}" y="11">${n}</text>`
    ),
    ...squares(bottom).map(
      (n) => `<text x="3" y="${n * square + 11}">${n}</text>`
    )
  ]

  return /* html */ `
    <svg width="${width}" height="${height}" aria-hidden="true">
      <defs>
        <pattern id="half" width="25" height="25" patternUnits="userSpaceOnUse">
          <path d="M.5 0V25M0 .5H25"/>
        </pattern>
        <pattern id="full" width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M.5 0V50M0 .5H50"/>
        </pattern>
        <pattern id="ticks-x" width="50" height="28" patternUnits="userSpaceOnUse">
          <path d="M.5 0V28M10.5 22V28M20.5 22V28M30.5 22V28M40.5 22V28"/>
        </pattern>
        <pattern id="ticks-y" width="28" height="50" patternUnits="userSpaceOnUse">
          <path d="M0 .5H28M22 10.5H28M22 20.5H28M22 30.5H28M22 40.5H28"/>
        </pattern>
        <clipPath id="inside">
          <path d="M${edge} ${edge}H${right}V${bottom}H${edge}z"/>
        </clipPath>
      </defs>
      <g class="print" clip-path="url(#inside)">
        <rect class="half" width="100%" height="100%" fill="url(#half)"/>
        <rect class="full" width="100%" height="100%" fill="url(#full)"/>
        ${[30, 45, 60].map((d) => angleLine(d, square, originY, width + height)).join('')}
        <path class="angle" d="M${square + 200} ${originY}A200 200 0 0 0 ${square} ${originY - 200}M${square + 400} ${originY}A400 400 0 0 0 ${square} ${originY - 400}"/>
      </g>
      <path class="band" fill-rule="evenodd" d="M0 0H${width}V${height}H0zM${edge} ${edge}V${bottom}H${right}V${edge}z"/>
      <rect x="${edge}" width="${right - edge}" height="${edge}" fill="url(#ticks-x)"/>
      <rect y="${edge}" width="${edge}" height="${bottom - edge}" fill="url(#ticks-y)"/>
      <path class="frame" d="M${edge + 0.5} ${edge + 0.5}H${right}V${bottom}H${edge + 0.5}z"/>
      <g class="numbers">${numbers.join('')}</g>
    </svg>
  `
}

let mat = null // the <desk-mat> on the page

/** Squares, to one decimal: what you would read off the ruler */
const measure = (px) => (px / square).toFixed(1)

/**
 * Mark on the rulers how far a window reaches
 * @param {AppWindow|null} win - null when nothing is being dragged
 */
export const showExtent = (win) => mat?.showExtent(win)

/**
 * Draw the dashed line where a dragged window would snap to
 * @param {Rect|null} rect
 */
export const showCut = (rect) => mat?.showCut(rect)

const place = (el, { x, y, width, height }) =>
  Object.assign(el.style, {
    left: `${x}px`,
    top: `${y}px`,
    width: `${width}px`,
    height: `${height}px`
  })

export default class DeskMat extends HTMLElement {
  #mat
  #across
  #down
  #cut

  constructor() {
    super()

    this.attachShadow({ mode: 'open' })
    this.shadowRoot.adoptedStyleSheets = [sheet]
    this.shadowRoot.append(
      template(/* html */ `
        <div class="mat">
          <div class="drawing"></div>
          <p class="name">Personal <br>web desktop</p>
          <div class="figures" aria-hidden="true"></div>
          <div class="flakes" aria-hidden="true"></div>
          <span class="extent across" hidden></span>
          <span class="extent down" hidden></span>
        </div>
        <div class="cut" hidden></div>
      `).content
    )
    this.#mat = this.shadowRoot.querySelector('.drawing')
    this.#across = this.shadowRoot.querySelector('.across')
    this.#down = this.shadowRoot.querySelector('.down')
    this.#cut = this.shadowRoot.querySelector('.cut')
    showFigures(this.shadowRoot.querySelector('.figures'))
    showFlakes(this.shadowRoot.querySelector('.flakes'))
  }

  connectedCallback() {
    mat = this
    this.#draw()
    window.addEventListener('resize', this.#draw)
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this.#draw)
  }

  #draw = () => {
    const { width, height } = pageSize()
    this.#mat.replaceChildren(template(drawMat(width, height)).content)
  }

  showExtent(win) {
    this.#across.hidden = this.#down.hidden = !win
    if (!win) return
    const { x, y, width, height } = win.rect
    const stock = win.style.getPropertyValue('--stock')
    place(this.#across, { x, y: 0, width, height: edge })
    place(this.#down, { x: 0, y, width: edge, height })
    this.#across.textContent = measure(width)
    this.#down.textContent = measure(height)
    this.style.setProperty('--stock', stock)
  }

  showCut(rect) {
    this.#cut.hidden = !rect
    if (rect) place(this.#cut, rect)
  }
}

// register element
customElements.define('desk-mat', DeskMat)
