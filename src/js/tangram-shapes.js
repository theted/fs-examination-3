/**
 * The tangram as data: seven pieces cut from one square, and figures to lay
 * with them. One unit is a square of the grid on the table, and the uncut
 * square is 4 units wide. y points down.
 */

/** Diagonal of a square with sides of 1 */
const d = Math.SQRT2

/** The corners of each piece before it is turned; the first is at 0,0 */
const large = [
  [0, 0],
  [2 * d, 0],
  [0, 2 * d]
]
const medium = [
  [0, 0],
  [2, 0],
  [0, 2]
]
const small = [
  [0, 0],
  [d, 0],
  [0, d]
]
const square = [
  [0, 0],
  [d, 0],
  [d, d],
  [0, d]
]
const slanted = [
  [0, 0],
  [2, 0],
  [3, 1],
  [1, 1]
]

const average = (points) => {
  const sum = points.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0])
  return sum.map((n) => n / points.length)
}

const piece = (name, color, corners) => {
  // pieces turn around their middle
  const [middleX, middleY] = average(corners)
  return {
    name,
    color,
    corners: corners.map(([x, y]) => [x - middleX, y - middleY])
  }
}

/** The order of the pieces in figures, trays and saved tables */
export const pieces = [
  piece('Large red triangle', 'red', large),
  piece('Large yellow triangle', 'yellow', large),
  piece('Medium blue triangle', 'blue', medium),
  piece('Small pink triangle', 'pink', small),
  piece('Small orange triangle', 'orange', small),
  piece('Green square', 'mint', square),
  piece('Lilac parallelogram', 'lilac', slanted)
]

/** The only piece that is different from the other side */
export const flippable = 6

/**
 * @typedef {{x: number, y: number, turn: number, flip: boolean}} Place
 *   where the middle of a piece is, how many times it is turned by 45
 *   degrees, and whether it lies on its other side
 */

/**
 * @param {number} index - of the piece
 * @param {Place} place
 * @returns {number[][]} its corners
 */
export const cornersAt = (index, { x, y, turn, flip }) => {
  const angle = (turn * Math.PI) / 4
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return pieces[index].corners.map(([cornerX, cornerY]) => {
    const fromX = flip ? -cornerX : cornerX
    return [x + fromX * cos - cornerY * sin, y + fromX * sin + cornerY * cos]
  })
}

/** Places are written down as [turn, x, y, flip], with x, y of the first corner */
const readPlaces = (list) =>
  list.map(([turn, x, y, flip = false], i) => {
    const [[cornerX, cornerY]] = cornersAt(i, { x: 0, y: 0, turn, flip })
    return { x: x - cornerX, y: y - cornerY, turn, flip }
  })

/**
 * The figures, easy ones first, each with one way to lay it. All corners are
 * on the grid.
 */
// prettier-ignore
export const figures = Object.entries({
  rabbit: [[1, -1, 2], [7, -1, 2], [6, 1, 4], [3, -2, 3], [3, 1, -2], [1, 1, -2], [2, 2, -1, true]],
  dancer: [[5, 0, 1], [1, 0, 1], [4, 4, -1], [7, -1, 4], [7, 1, 4], [1, 0, -3], [2, -2, -1, true]],
  swan: [[1, 0, 1], [5, 2, 3], [4, 4, 1], [1, -2, -1], [3, -1, 2], [1, -1, -2], [2, 0, -1]],
  'fir tree': [[1, -1, 1], [1, 0, -2], [6, 1, 3], [7, -1, 1], [1, 0, 3], [1, 0, -4], [2, 1, 3, true]],
  cat: [[1, -1, 1], [3, 1, -1], [6, 1, 3], [7, 0, -2], [7, 0, 2], [1, 0, 0], [2, 3, 3, true]],
  fish: [[7, -1, 0], [7, 1, 0], [6, -1, 2], [5, -1, 0], [7, -2, 1], [1, -2, -1], [0, 1, -2, true]],
  steamer: [[5, -2, 3], [1, 0, 1], [0, 2, 1], [3, 1, -2], [7, 0, 1], [1, 0, -1], [2, 2, 3, true]],
  barn: [[1, -1, 0], [5, 1, 2], [4, 3, 2], [3, -1, 0], [1, 0, -1], [1, -1, -2], [2, -2, -1]],
  'sailing boat': [[5, -1, 3], [3, 1, -1], [4, 1, 3], [1, 1, -1], [3, 2, 2], [1, 2, 0], [0, 2, 0, true]],
  lighthouse: [[1, 0, 1], [3, 1, 0], [2, 2, 1], [7, 0, -1], [1, 1, 0], [1, 0, -3], [2, -1, 0]],
  fox: [[3, 0, -1], [5, 0, 3], [4, 2, 1], [1, 0, -1], [7, 1, -2], [1, 1, -2], [0, 1, 0, true]],
  square: [[5, 0, 0], [3, 0, 0], [4, 2, 2], [1, 0, 0], [7, 1, -1], [1, 1, -1], [0, 1, 1, true]]
}).map(([name, list]) => ({ name, solution: readPlaces(list) }))

/** @param {string} name */
export const figureNamed = (name) =>
  figures.find((figure) => figure.name === name)

/** Where the pieces wait, next to the figure on a wide table... */
// prettier-ignore
const besideFigure = readPlaces(
  [[3, 7, -2], [7, 8, -2], [6, 5, 4], [5, 7, -3], [1, 7, -1], [1, 9, 2], [0, 6, 1]]
)
/** ...and below it on a tall one: the same, turned by 90 degrees */
const belowFigure = besideFigure.map(({ x, y, turn, flip }) => ({
  x: -y,
  y: x,
  turn: turn + 2,
  flip
}))

/** @returns {Place[]} */
export const trayPlaces = (isWide) => (isWide ? besideFigure : belowFigure)

/** SVG path data of one or more pieces */
export const outline = (places) =>
  places
    .map((place, i) => place && cornersAt(i, place))
    .filter(Boolean)
    .map((corners) => {
      const points = corners.map((point) =>
        point.map((n) => Math.round(n * 1000) / 1000).join(' ')
      )
      return `M${points.join('L')}z`
    })
    .join('')

/** SVG of a figure, laid with the pieces in their own colors */
export const figureSvg = ({ solution }) =>
  solution
    .map((place, i) => {
      const alone = solution.map((_, other) => (other === i ? place : null))
      return `<path class="${pieces[i].color}" d="${outline(alone)}"/>`
    })
    .join('')

const isWhole = (n) => Math.abs(n - Math.round(n)) < 0.01

/**
 * Move a piece as little as possible to get its corners on the grid: as many
 * as can be, since a piece that is turned halfway only fits with one
 * @param {number} index
 * @param {Place} place
 * @returns {Place}
 */
export const snap = (index, place) => {
  const corners = cornersAt(index, place)
  const [best] = corners
    .map(([x, y]) => {
      const [byX, byY] = [Math.round(x) - x, Math.round(y) - y]
      const fitting = corners.filter(
        (corner) => isWhole(corner[0] + byX) && isWhole(corner[1] + byY)
      )
      return { byX, byY, fitting: fitting.length }
    })
    .sort(
      (a, b) =>
        b.fitting - a.fitting ||
        Math.hypot(a.byX, a.byY) - Math.hypot(b.byX, b.byY)
    )
  return { ...place, x: place.x + best.byX, y: place.y + best.byY }
}

const isInside = ([x, y], corners) => {
  let inside = false
  corners.forEach(([x1, y1], i) => {
    const [x2, y2] = corners.at(i - 1)
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1)
      inside = !inside
  })
  return inside
}

/** A point in each quarter of a grid square, cut along its diagonals */
const quarters = [
  [0.5, 0.2],
  [0.8, 0.5],
  [0.5, 0.8],
  [0.2, 0.5]
]

/** Points spread over a figure, one for each quarter square in it */
export const pointsIn = (places) => {
  const outlines = places.map((place, i) => cornersAt(i, place))
  const all = outlines.flat()
  const from = [0, 1].map((axis) =>
    Math.round(Math.min(...all.map((corner) => corner[axis])))
  )
  const to = [0, 1].map((axis) =>
    Math.round(Math.max(...all.map((corner) => corner[axis])))
  )
  const points = []
  for (let x = from[0]; x < to[0]; x++)
    for (let y = from[1]; y < to[1]; y++)
      for (const [byX, byY] of quarters) {
        const point = [x + byX, y + byY]
        if (outlines.some((corners) => isInside(point, corners)))
          points.push(point)
      }
  return points
}

/**
 * Whether the pieces fill a figure, in this way or another. They are exactly
 * as large as the figure together: if none of it is left open, no piece
 * sticks out or overlaps.
 * @param {{solution: Place[]}} figure
 * @param {Place[]} places
 */
export const isLaid = ({ solution }, places) => {
  const outlines = places.map((place, i) => cornersAt(i, place))
  return pointsIn(solution).every((point) =>
    outlines.some((corners) => isInside(point, corners))
  )
}

const covers = (a, b) =>
  a.every(([x, y]) =>
    b.some(([otherX, otherY]) => Math.hypot(x - otherX, y - otherY) < 0.05)
  )

/**
 * The next piece to put in place for someone who is stuck
 * @param {{solution: Place[]}} figure
 * @param {Place[]} places
 * @returns {{index: number, place: Place}|null} null if all are in place
 */
export const hint = ({ solution }, places) => {
  // two pieces of the same shape can change places
  const isSame = (a, b) =>
    pieces[a].corners.every(
      ([x, y], i) =>
        x === pieces[b].corners[i]?.[0] && y === pieces[b].corners[i]?.[1]
    )
  const free = new Set(places.keys())
  const open = []
  solution.forEach((place, spot) => {
    const corners = cornersAt(spot, place)
    const there = [...free].find(
      (i) => isSame(i, spot) && covers(cornersAt(i, places[i]), corners)
    )
    if (there === undefined) open.push(spot)
    else free.delete(there)
  })
  if (open.length === 0) return null
  const [spot] = open
  const index = [...free].find((i) => isSame(i, spot))
  return { index, place: solution[spot] }
}
