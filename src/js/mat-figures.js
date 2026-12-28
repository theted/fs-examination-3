/**
 * Tangram figures that were left on the mat. They lie on its printed grid:
 * one unit of a figure is half a square.
 */
import storage from './storage.js'
import { edge, pageSize, square } from './desk.js'
import { isCompact } from './windows.js'
import { figureNamed, figureSvg } from './tangram-shapes.js'

const key = 'mat-figures'
const unit = square / 2
const half = 5 // units from the middle of a figure to the edge of its drawing

/** @returns {string[]} names of the figures on the mat */
const loadFigures = () => (storage.getList(key) ?? []).filter(figureNamed)

export const isOnMat = (name) => loadFigures().includes(name)

/** Leave a figure on the mat, or take it away again */
export const toggleOnMat = (name) => {
  const others = loadFigures().filter((other) => other !== name)
  storage.setJSON(key, isOnMat(name) ? others : [...others, name])
  storage.announce(key)
}

/** Spread them out like the snowflakes, but on the lines of the grid */
const spot = (n) => {
  const { width, height } = pageSize()
  const snapped = (share, size) => {
    const [from, to] = [edge + half * unit, size - half * unit]
    const at = from + share * Math.max(0, to - from)
    return Math.round(at / square) * square - half * unit
  }
  // the first ones stay clear of the mat's name, see mat.css
  const start = isCompact() ? 0.55 : 0.08
  return {
    left: snapped((n * 0.618034 + 0.86) % 1, width),
    top: snapped((n * 0.381966 + start) % 0.8, height)
  }
}

/**
 * Keep an element filled with the figures on the mat
 * @param {HTMLElement} el
 */
export const showFigures = (el) => {
  const show = () => {
    // only names of figures we know get here, see loadFigures()
    el.innerHTML = loadFigures()
      .map(
        (name) =>
          `<svg class="figure" viewBox="${-half} ${-half} ${2 * half} ${2 * half}">${figureSvg(figureNamed(name))}</svg>`
      )
      .join('')
    ;[...el.children].forEach((figure, i) => {
      const { left, top } = spot(i)
      Object.assign(figure.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${2 * half * unit}px`
      })
    })
  }
  show()
  window.addEventListener('resize', show)
  storage.subscribe(({ key: changed }) => {
    if (changed === key) show()
  })
}
