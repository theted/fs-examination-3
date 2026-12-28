/**
 * The open windows: the order they lie in, which one is active, and saving
 * where they are.
 */
import storage from './storage.js'

/** Where a window can snap to */
export const zones = [
  'fill',
  'left',
  'right',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right'
]

const orderKey = 'windows-order'

const opened = [] // in opening order
const stack = [] // in stacking order, top-most last
const listeners = new Set()

// On a phone there is room for one sheet at a time: the active window fills
// the desk and the others wait as tabs behind the ruler.
const compact = window.matchMedia('(max-width: 640px), (max-height: 460px)')
export const isCompact = () => compact.matches

/** The tab of each window that is tucked away, see app-icons.js */
export const tabs = new WeakMap()

/** @returns {AppWindow|undefined} the top-most window that is not tucked away */
export const activeWindow = () => stack.findLast((win) => !win.tucked)

/** @returns {AppWindow[]} most recently used first */
export const recentWindows = () => stack.toReversed()

/** @returns {number} how many windows of an app are open */
export const countWindows = (tag) =>
  opened.filter((win) => win.localName === tag).length

/** @returns {AppWindow[]} the windows shown as a tab, in opening order */
export const tabbedWindows = () => {
  const active = activeWindow()
  return opened.filter((win) => win.tucked || (isCompact() && win !== active))
}

/**
 * Run a callback whenever windows open, close, or change places
 * @param {() => void} callback
 */
export const onWindowsChange = (callback) => listeners.add(callback)

/** Bring every window, and everyone who is listening, up to date */
export const windowsChanged = () => {
  const active = activeWindow()
  stack.forEach((win, i) => {
    win.style.zIndex = 2 + i
    win.classList.toggle('focused', win === active)
    win.classList.toggle('covered', isCompact() && win !== active)
  })
  for (const win of opened) win.layout()
  for (const listener of listeners) listener()
}

const drop = (list, win) => {
  const index = list.indexOf(win)
  if (index !== -1) list.splice(index, 1)
}

/** What a saved order calls a window: its app, and which one of that app */
const place = (win) => {
  const { localName } = win
  const siblings = opened.filter((other) => other.localName === localName)
  return `${localName} ${siblings.indexOf(win)}`
}

const saveOrder = () => storage.setJSON(orderKey, stack.map(place))

/** Put a window on top, keeping the order of the others */
export const raiseWindow = (win) => {
  if (stack.at(-1) === win || !opened.includes(win)) return
  drop(stack, win)
  stack.push(win)
  windowsChanged()
  saveOrder()
}

export const addWindow = (win) => {
  if (opened.includes(win)) return
  opened.push(win)
  stack.push(win)
  windowsChanged()
  saveOrder()
}

export const removeWindow = (win) => {
  if (!opened.includes(win)) return
  drop(opened, win)
  drop(stack, win)
  windowsChanged()
  saveOrder()
}

/** @returns {string[]} the order the windows lay in, see restoreOrder() */
export const loadOrder = () => storage.getList(orderKey) ?? []

/**
 * Stack the windows as they were last time. Call it once all of them are
 * open again; windows the order doesn't mention stay at the bottom.
 * @param {string[]} order - from loadOrder(), read before opening any window
 */
export const restoreOrder = (order) => {
  const rank = new Map(stack.map((win) => [win, order.indexOf(place(win))]))
  if (![...rank.values()].some((index) => index >= 0)) return
  stack.sort((a, b) => rank.get(a) - rank.get(b))
  windowsChanged()
  saveOrder()
}

/**
 * Save the windows of an app together, so closing one leaves the others alone
 * @param {string} tag - window element name, e.g. 'notes-app'
 */
export const saveWindows = (tag) => {
  const states = opened
    .filter((win) => win.localName === tag)
    .map((win) => win.state)
  if (states.length) storage.setJSON(tag, states)
  else storage.remove(tag)
}

/** One saved window, without anything that isn't understood */
const readState = (saved) => {
  const { x, y, width, height, snap, tucked, view } = saved ?? {}
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return {
    x,
    y,
    ...(width > 0 && height > 0 && { width, height }),
    ...(zones.includes(snap) && { snap }),
    ...(tucked === true && { tucked }),
    ...(view && { view }) // the app checks this one
  }
}

/**
 * The saved windows of an app. Older versions saved only x and y, and before
 * that a single {x, y} for the whole app.
 * @param {string} tag - window element name, e.g. 'notes-app'
 * @returns {{x: number, y: number, width?: number, height?: number,
 *   snap?: string, tucked?: boolean, view?: *}[]}
 */
export const loadWindows = (tag) => {
  const saved = storage.getJSON(tag)
  const list = Array.isArray(saved) ? saved : [saved]
  return list.map(readState).filter(Boolean)
}

compact.addEventListener('change', windowsChanged)
window.addEventListener('resize', windowsChanged)
// a dock that hides leaves more room for the windows
storage.subscribe(({ key }) => {
  if (key === 'settings-autoHide') windowsChanged()
})
