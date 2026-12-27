/**
 * The desk: how big things on it are, and where windows fit. All in px.
 */
import storage from './storage.js'
import { isCompact, tabbedWindows } from './windows.js'

/** One printed square of the mat; new windows open on its lines */
export const square = 50

/** The rulers printed on the mat, along the top and left */
export const edge = 28

/** Between the mat's frame and the other two sides, and between windows */
export const margin = 12

const dockHeight = 78 // the steel ruler
const tabHeight = 32 // windows tucked behind it

const magnetism = 8 // how close an edge has to be to pull
const zoneDepth = 10 // how near the screen's edge the pointer has to get

/** The same sizes for the style sheets */
export const setDeskSizes = () => {
  const { style } = document.documentElement
  style.setProperty('--desk-margin', `${margin}px`)
  style.setProperty('--dock-height', `${dockHeight}px`)
  style.setProperty('--tab-height', `${tabHeight}px`)
}

/**
 * The size of the page. Not window.innerWidth: phones make that wider when
 * something sticks out.
 */
export const pageSize = () => {
  const { clientWidth, clientHeight } = document.documentElement
  return { width: clientWidth, height: clientHeight }
}

/** @typedef {{x: number, y: number, width: number, height: number}} Rect */

/** @returns {Rect} the part of the mat that windows can fill */
export const workArea = () => {
  const page = pageSize()
  const start = isCompact() ? 8 : edge
  const end = isCompact() ? 8 : margin
  const dockHides =
    storage.get('settings-autoHide') === 'true' &&
    !window.matchMedia('(pointer: coarse)').matches
  const below = dockHides
    ? margin
    : dockHeight + end + (tabbedWindows().length > 0 ? tabHeight : 0)
  return {
    x: start,
    y: start,
    width: page.width - start - end,
    height: page.height - start - below - end
  }
}

/**
 * @param {string} zone - see `zones` in windows.js
 * @returns {Rect} the space a window snapped there gets
 */
export const zoneRect = (zone) => {
  const area = workArea()
  const gap = margin
  const half = {
    width: Math.floor((area.width - gap) / 2),
    height: Math.floor((area.height - gap) / 2)
  }
  const isHalf = zone !== 'fill'
  const isQuarter = zone.includes('-')
  const width = isHalf ? half.width : area.width
  const height = isQuarter ? half.height : area.height
  return {
    x: zone.endsWith('right') ? area.x + area.width - width : area.x,
    y: zone.startsWith('bottom') ? area.y + area.height - height : area.y,
    width,
    height
  }
}

/**
 * Where a dragged window would snap to
 * @param {number} x - of the pointer
 * @param {number} y
 * @returns {string|null}
 */
export const zoneAt = (x, y) => {
  const { width, height } = pageSize()
  const atLeft = x <= zoneDepth
  const atRight = x >= width - zoneDepth
  if (!atLeft && !atRight) return y <= zoneDepth ? 'fill' : null

  const side = atLeft ? 'left' : 'right'
  if (y < height / 4) return `top-${side}`
  if (y > (height * 3) / 4) return `bottom-${side}`
  return side
}

/** Does a span overlap another one, or nearly? */
const near = (startA, sizeA, startB, sizeB) =>
  startA < startB + sizeB + magnetism && startB < startA + sizeA + magnetism

/**
 * Pull a rectangle to edges that are close by: the work area's, and those of
 * the windows next to it
 * @param {Rect} rect
 * @param {Rect[]} others
 * @returns {number[]} [x, y]
 */
export const magnet = (rect, others) => {
  const area = workArea()
  const linesX = [area.x, area.x + area.width]
  const linesY = [area.y, area.y + area.height]
  for (const other of others) {
    if (near(rect.y, rect.height, other.y, other.height))
      linesX.push(other.x, other.x + other.width)
    if (near(rect.x, rect.width, other.x, other.width))
      linesY.push(other.y, other.y + other.height)
  }

  const pull = (start, size, lines) => {
    const moves = lines
      .flatMap((line) => [line - start, line - start - size])
      .filter((move) => Math.abs(move) <= magnetism)
      .sort((a, b) => Math.abs(a) - Math.abs(b))
    return start + (moves[0] ?? 0)
  }
  return [pull(rect.x, rect.width, linesX), pull(rect.y, rect.height, linesY)]
}
