/**
 * Paper snowflakes: draw around a piece of the folded paper to cut it out, and
 * the unfolded sheet shows the same cut twelve times. Finished snowflakes can
 * be left on the mat, or saved as an SVG file.
 */
import snowflakeCss from '../css/components/snowflake.css?inline'
import AppWindow from './appwindow.js'
import htmlTemplate from './snowflake.html.js'
import storage from './storage.js'
import { stylesheet, template } from './helpers.js'
import {
  addFlake,
  flakeSvg,
  isCut,
  loadFlakes,
  removeFlakes,
  wedgePath
} from './flakes.js'

const sheet = stylesheet(snowflakeCss)
const draftKey = 'snowflake-draft'
const minArea = 12 // smaller cuts are slips of the hand

/** The paper starts with a few cuts, so there is something to look at */
const startCuts = [
  [
    [0, -30],
    [10, -38],
    [0, -46]
  ],
  [
    [24, -40],
    [9, -54],
    [30, -62]
  ],
  [
    [-2, -104],
    [18, -78],
    [9, -72],
    [-2, -84]
  ],
  [
    [60, -80],
    [30, -78],
    [54, -104]
  ]
]

const random = (min, max) => min + Math.random() * (max - min)

/** The area inside a cut, which is a list of [x, y] points */
const area = (cut) =>
  Math.abs(
    cut.reduce((sum, [x, y], i) => {
      const [nextX, nextY] = cut[(i + 1) % cut.length]
      return sum + x * nextY - nextX * y
    }, 0) / 2
  )

/** A notch from one of the folds or the outer edge, as scissors would make */
const randomCut = () => {
  const from = random(16, 92) // distance from the tip
  const size = random(5, 13)
  const depth = random(8, 26)
  const side = Math.random() < 0.5 ? 0 : 1 // which fold
  const tilt = random(-14, 14)
  const points = [
    [-2, -from],
    [depth, -(from + tilt)],
    [-2, -(from + size)]
  ]
  if (side === 0) return points
  // mirrored in the middle of the 30 degree wedge, to start from the other fold
  const angle = Math.PI / 6
  return points.map(([x, y]) => [
    -x * Math.cos(angle) - y * Math.sin(angle),
    -x * -Math.sin(angle) + y * Math.cos(angle)
  ])
}

export default class SnowflakeApp extends AppWindow {
  #cuts = storage.getList(draftKey)?.filter(isCut) ?? startCuts
  #line = null // the points of the cut being drawn
  #folded
  #paper
  #knife
  #result
  #status
  #undo
  #clear

  constructor() {
    super()

    this._addStyles(sheet)
    this._contentElem.append(htmlTemplate.content.cloneNode(true))
    this.setTitle('Snowflake')

    const find = (selector) => this._contentElem.querySelector(selector)
    this.#folded = find('.folded')
    this.#paper = find('.paper')
    this.#knife = find('.knife')
    this.#result = find('.result')
    this.#status = find('.status')
    this.#undo = find('[name="undo"]')
    this.#clear = find('[name="take-down"]')
    for (const path of this._contentElem.querySelectorAll('.outline'))
      path.setAttribute('d', wedgePath)

    find('[name="cut"]').addEventListener('click', () =>
      this.#change([...this.#cuts, randomCut()])
    )
    this.#undo.addEventListener('click', () =>
      this.#change(this.#cuts.slice(0, -1))
    )
    find('[name="new"]').addEventListener('click', () => this.#change([]))
    find('[name="leave"]').addEventListener('click', () => {
      addFlake(this.#cuts)
      this.#showFlakes('It lies on the mat now, under the sheets')
    })
    this.#clear.addEventListener('click', () => {
      removeFlakes()
      this.#showFlakes('The snowflakes are off the mat')
    })
    find('[name="save"]').addEventListener('click', () => this.#save())

    this.#setupKnife()
    this.#draw()
    this.#showFlakes('')
  }

  #change(cuts) {
    this.#cuts = cuts
    storage.setJSON(draftKey, cuts)
    this.#status.textContent = ''
    this.#draw()
  }

  #draw() {
    // only numbers get into the markup, see isCut()
    const cuts = this.#cuts
      .map((cut) => `<path d="M${cut.map((p) => p.join(' ')).join('L')}z"/>`)
      .join('')
    this.#paper.innerHTML = cuts
    this.#result.replaceChildren(template(flakeSvg(this.#cuts)).content)
    this.#undo.disabled = this.#cuts.length === 0
  }

  #showFlakes(text) {
    this.#status.textContent = text
    this.#clear.disabled = loadFlakes().length === 0
  }

  /**
   * Cut with the pointer: the line closes itself, and what is inside it
   * falls out
   */
  #setupKnife() {
    const point = (event) => {
      const box = this.#folded.getBoundingClientRect()
      const { x, y, width, height } = this.#folded.viewBox.baseVal
      const scale = Math.min(box.width / width, box.height / height)
      const left = box.x + (box.width - width * scale) / 2
      const top = box.y + (box.height - height * scale) / 2
      return [
        Math.round((x + (event.clientX - left) / scale) * 10) / 10,
        Math.round((y + (event.clientY - top) / scale) * 10) / 10
      ]
    }

    this.#folded.addEventListener('pointerdown', (event) => {
      if (this.#line || event.button !== 0) return
      this.#line = { id: event.pointerId, points: [point(event)] }
      this.#folded.setPointerCapture(event.pointerId)
    })
    this.#folded.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.#line?.id) return
      const { points } = this.#line
      const [x, y] = point(event)
      const [lastX, lastY] = points.at(-1)
      if (Math.hypot(x - lastX, y - lastY) < 1.5 || points.length > 400) return
      points.push([x, y])
      this.#knife.setAttribute('points', points.map(String).join(' '))
    })
    const end = (event) => {
      if (event.pointerId !== this.#line?.id) return
      const { points } = this.#line
      this.#line = null
      this.#knife.removeAttribute('points')
      if (event.type === 'pointerup' && isCut(points) && area(points) > minArea)
        this.#change([...this.#cuts, points])
    }
    this.#folded.addEventListener('pointerup', end)
    this.#folded.addEventListener('pointercancel', end)
  }

  #save() {
    const file = new Blob([flakeSvg(this.#cuts)], { type: 'image/svg+xml' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'snowflake.svg'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }
}

// register element
customElements.define('snowflake-app', SnowflakeApp)
