/**
 * localStorage access, plus a tiny publish/subscribe for setting changes.
 *
 * Browsers can refuse localStorage altogether (all site data blocked), or
 * only new values (storage full). The desktop still has to start then, so
 * reads fall back to a copy that lasts until the page is closed.
 */
const unsaved = new Map()

const storage = {
  /**
   * @param {string} key
   * @returns {string|null}
   */
  get(key) {
    if (unsaved.has(key)) return unsaved.get(key)
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },

  /**
   * @param {string} key
   * @returns {*} the parsed value, or null if missing or not valid JSON
   */
  getJSON(key) {
    try {
      return JSON.parse(this.get(key))
    } catch {
      return null
    }
  },

  /**
   * @param {string} key
   * @returns {Array|null} the saved list, or null if missing or not a list
   */
  getList(key) {
    const list = this.getJSON(key)
    return Array.isArray(list) ? list : null
  },

  /**
   * @param {string} key
   * @param {string} value
   * @returns {boolean} false if it will be gone when the page is closed
   */
  set(key, value) {
    try {
      localStorage.setItem(key, value)
      unsaved.delete(key)
      return true
    } catch {
      unsaved.set(key, String(value))
      return false
    }
  },

  /**
   * @param {string} key
   * @param {*} value - saved as JSON
   * @returns {boolean} see set()
   */
  setJSON(key, value) {
    return this.set(key, JSON.stringify(value))
  },

  /**
   * @param {string} key
   */
  remove(key) {
    unsaved.delete(key)
    try {
      localStorage.removeItem(key)
    } catch {
      // nothing was saved there
    }
  },

  /**
   * Save a value and announce the change with a `storage-update` event
   * @param {string} key
   * @param {*} value
   */
  publish(key, value) {
    this.set(key, value)
    this.announce(key, value)
  },

  /**
   * Tell subscribers about a change that is already saved
   * @param {string} key
   * @param {*} [value]
   */
  announce(key, value) {
    document.body.dispatchEvent(
      new CustomEvent('storage-update', { detail: { key, value } })
    )
  },

  /**
   * Run a callback for every announced change
   * @param {(change: { key: string, value: * }) => void} callback
   * @returns {() => void} call it to stop listening
   */
  subscribe(callback) {
    const listener = (event) => callback(event.detail)
    document.body.addEventListener('storage-update', listener)
    return () => document.body.removeEventListener('storage-update', listener)
  }
}

// a change made in another tab of the browser
window.addEventListener('storage', ({ key, newValue }) => {
  if (key) storage.announce(key, newValue)
})

export default storage
