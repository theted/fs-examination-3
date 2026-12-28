/**
 * Main app wrapper - global component responsible for application initialization
 * and wrapping of sub-modules.
 */
import './app-icons.js'
import './desk-mat.js'
import './desk-measure.js'
import './window-switcher.js'
import { applyBackground } from './background.js'
import { setDeskSizes } from './desk.js'
import { template } from './helpers.js'
import storage from './storage.js'
import Config from './config.js'

export default class AppWrap extends HTMLElement {
  constructor() {
    super()

    this.init()
    this.attachShadow({ mode: 'open' })
    this.shadowRoot.append(
      template(/* html */ `
        <desk-mat></desk-mat>
        <app-icons></app-icons>
        <desk-measure></desk-measure>
        <window-switcher></window-switcher>
      `).content
    )
  }

  /**
   * Apply the saved theme and background
   */
  init() {
    const theme = storage.get('setting-theme')
    document.documentElement.dataset.theme = Config.availableThemes.includes(
      theme
    )
      ? theme
      : Config.defaults.theme
    setDeskSizes()
    applyBackground()
  }
}

// register element
customElements.define('app-wrap', AppWrap)
