/**
 * An icon: <app-icon img="close"> shows /image/icons/close.svg. App icons
 * ("notes-app") are pictures in their own colors; the others are used as a
 * mask, so they take the current text color.
 */
import iconCss from '../css/components/icon.css?inline'
import { stylesheet, template } from './helpers.js'

const sheet = stylesheet(iconCss)

export default class AppIcon extends HTMLElement {
  static observedAttributes = ['img']

  #glyph

  constructor() {
    super()

    this.attachShadow({ mode: 'open' })
    this.shadowRoot.adoptedStyleSheets = [sheet]
    this.shadowRoot.append(
      template(/* html */ `<span class="glyph"></span>`).content
    )
    this.#glyph = this.shadowRoot.querySelector('.glyph')
  }

  attributeChangedCallback(name, oldValue, img) {
    if (img === oldValue) return
    this.#glyph.classList.toggle('picture', img.endsWith('-app'))
    this.#glyph.style.setProperty('--icon', `url("/image/icons/${img}.svg")`)
  }
}

// register element
customElements.define('app-icon', AppIcon)
