/**
 * Switch windows from the keyboard: hold Ctrl and press the key below Esc
 * (§ or `) to go through them, most recently used first, and let go of Ctrl
 * to pick one. Shift goes backwards, Escape cancels.
 */
import switcherCss from '../css/components/switcher.css?inline'
import './app-icon.js'
import { addTo, stylesheet, template } from './helpers.js'
import { recentWindows } from './windows.js'

const sheet = stylesheet(switcherCss)

export default class WindowSwitcher extends HTMLElement {
  #windows = [] // while switching
  #index = 0
  #panel
  #list
  #status

  constructor() {
    super()

    this.attachShadow({ mode: 'open' })
    this.shadowRoot.adoptedStyleSheets = [sheet]
    this.shadowRoot.append(
      template(/* html */ `
        <div class="panel" hidden><ul></ul></div>
        <p class="status" role="status"></p>
      `).content
    )
    this.#panel = this.shadowRoot.querySelector('.panel')
    this.#list = this.shadowRoot.querySelector('ul')
    this.#status = this.shadowRoot.querySelector('.status')
  }

  connectedCallback() {
    window.addEventListener('keydown', this.#keydown, true)
    window.addEventListener('keyup', this.#keyup, true)
    window.addEventListener('blur', this.#cancel)
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this.#keydown, true)
    window.removeEventListener('keyup', this.#keyup, true)
    window.removeEventListener('blur', this.#cancel)
  }

  get #active() {
    return this.#windows.length > 0
  }

  #keydown = (event) => {
    if (event.code === 'Backquote' && event.ctrlKey && !event.altKey) {
      // a dialog has to be answered first
      if (document.querySelector('app-modal')) return
      event.preventDefault()
      if (!this.#active) this.#open()
      this.#move(event.shiftKey ? -1 : 1)
    } else if (this.#active && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      this.#cancel()
    }
  }

  #keyup = (event) => {
    if (event.key !== 'Control' || !this.#active) return
    const chosen = this.#windows[this.#index]
    this.#cancel()
    chosen?.show()
  }

  #open() {
    this.#windows = recentWindows()
    this.#index = 0
    this.#list.replaceChildren()
    for (const win of this.#windows) {
      const item = addTo(this.#list, 'li')
      item.style.setProperty('--stock', `var(--stock-${win.app})`)
      addTo(item, 'app-icon').setAttribute('img', win.localName)
      addTo(item, 'span', win.heading)
    }
    this.#panel.hidden = !this.#active
  }

  #move(by) {
    if (!this.#active) return
    const { length } = this.#windows
    this.#index = (this.#index + by + length) % length
    ;[...this.#list.children].forEach((item, i) =>
      item.classList.toggle('chosen', i === this.#index)
    )
    this.#list.children[this.#index].scrollIntoView({ block: 'nearest' })
    this.#status.textContent = this.#windows[this.#index].heading
  }

  #cancel = () => {
    this.#windows = []
    this.#panel.hidden = true
    this.#status.textContent = ''
  }
}

// register element
customElements.define('window-switcher', WindowSwitcher)
