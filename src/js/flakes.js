/**
 * Snowflakes as data: a list of cuts in a 30 degree wedge of folded paper.
 * The tip of the wedge, the middle of the snowflake, is at 0,0. Also keeps the
 * snowflakes that were left on the mat.
 */
import storage from './storage.js'

const key = 'snowflakes'
const maxFlakes = 24
const radius = 100
const sides = 12

const tip = [
  Math.sin(Math.PI / 6) * radius,
  -Math.cos(Math.PI / 6) * radius
].map((n) => n.toFixed(2))

/** The outline of the folded paper */
export const wedgePath = `M0 0V${-radius}L${tip.join(' ')}z`

/**
 * Whether a value is a cut: at least three points, all of them numbers. Saved
 * snowflakes are checked with this before they are drawn.
 */
export const isCut = (cut) =>
  Array.isArray(cut) &&
  cut.length >= 3 &&
  cut.every(
    (point) =>
      Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
  )

let count = 0

/**
 * The unfolded snowflake
 * @param {number[][][]} cuts
 * @returns {string} SVG
 */
export const flakeSvg = (cuts) => {
  const id = `wedge-${++count}` // masks are found by id
  const holes = cuts
    .map((cut) => `M${cut.map((point) => point.join(' ')).join('L')}z`)
    .map((d) => `<path d="${d}"/>`)
    .join('')
  const wedges = Array.from({ length: sides }, (_, i) => {
    const turn = `rotate(${Math.floor(i / 2) * 60})`
    const transform = i % 2 ? `${turn} scale(-1 1)` : turn
    return `<use href="#${id}" transform="${transform}"/>`
  }).join('')

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-102 -102 204 204" fill="#fff">' +
    `<defs><mask id="${id}-mask" maskUnits="userSpaceOnUse" x="-2" y="-102" width="60" height="104">` +
    // slightly wider than the wedge, so no seams show between the folds
    `<path d="M-.6 .5V-100L${tip.join(' ')}z" fill="#fff" stroke="#fff" stroke-width="1"/>` +
    `<g fill="#000">${holes}</g></mask>` +
    `<path id="${id}" d="M-2 2V-102H58V2z" mask="url(#${id}-mask)"/></defs>` +
    `${wedges}</svg>`
  )
}

/** Where on the mat the next one goes: spread out, never the same place */
const scatter = (n) => ({
  // golden-ratio steps fill the space evenly however many there are
  left: 12 + ((n * 0.618034 + 0.52) % 1) * 78,
  top: 12 + ((n * 0.381966 * 1.7 + 0.18) % 1) * 62,
  size: 90 + ((n * 47) % 80),
  turn: (n * 37) % 60
})

/** @returns {{cuts: number[][][]}[]} the snowflakes on the mat */
export const loadFlakes = () =>
  (storage.getList(key) ?? [])
    .filter((flake) => Array.isArray(flake?.cuts) && flake.cuts.every(isCut))
    .slice(-maxFlakes)

const saveFlakes = (flakes) => {
  storage.setJSON(key, flakes)
  storage.announce(key)
}

export const addFlake = (cuts) =>
  saveFlakes([...loadFlakes(), { cuts }].slice(-maxFlakes))

export const removeFlakes = () => saveFlakes([])

/**
 * Keep an element filled with the snowflakes on the mat
 * @param {HTMLElement} el
 */
export const showFlakes = (el) => {
  const show = () => {
    el.innerHTML = loadFlakes()
      .map(({ cuts }) => `<div class="flake">${flakeSvg(cuts)}</div>`)
      .join('')
    ;[...el.children].forEach((flake, i) => {
      const { left, top, size, turn } = scatter(i)
      Object.assign(flake.style, {
        left: `${left}%`,
        top: `${top}%`,
        width: `${size}px`,
        rotate: `${turn}deg`
      })
    })
  }
  show()
  storage.subscribe(({ key: changed }) => {
    if (changed === key) show()
  })
}
