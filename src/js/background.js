/**
 * What the desktop looks like: a cutting mat in one of a few colors, or a
 * photo lying on it
 */
import storage from './storage.js'
import Config from './config.js'

const key = 'settings-background'

/**
 * The saved background: 'mat-green' and so on, or the path of a photo. Older
 * versions saved the full URL of the photo, which points at whatever host the
 * desktop ran on back then.
 * @returns {string}
 */
export const currentBackground = () => {
  const saved = storage.get(key)
  if (Config.availableMats.includes(saved)) return saved
  return (
    saved?.match(/\/image\/backgrounds\/\d+\.jpg$/)?.[0] ??
    Config.defaults.background
  )
}

/** Show the saved background */
export const applyBackground = () => {
  const background = currentBackground()
  const isMat = Config.availableMats.includes(background)
  const root = document.documentElement
  root.dataset.mat = isMat ? background : Config.defaults.background
  root.toggleAttribute('data-photo', !isMat)
  document.body.style.backgroundImage = isMat ? '' : `url("${background}")`
}

/** @param {string} background - a mat, or the path of a photo */
export const setBackground = (background) => {
  storage.set(key, background)
  applyBackground()
}
