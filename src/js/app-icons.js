/**
 * The dock: a steel ruler with an icon per app, which opens a new window of
 * it, and a notch for every open one. Windows that are tucked away stick out
 * behind it as tabs. Also reopens the windows that were open last time.
 */
import dockCss from '../css/components/dock.css?inline'
import './app-icon.js'
import Config from './config.js'
import { isMeasuring, toggleMeasure } from './desk-measure.js'
import storage from './storage.js'
import { square } from './desk.js'
import { addTemplate, addTo, stylesheet, template } from './helpers.js'
import {
  countWindows,
  loadOrder,
  loadWindows,
  onWindowsChange,
  restoreOrder,
  tabbedWindows,
  tabs
} from './windows.js'

const sheet = stylesheet(dockCss)
const maxNotches = 6
const windowApps = Config.availableApps.filter(
  (app) => !Config.tools.includes(app)
)

/** Display name of an app, e.g. 'memory' -> 'Memory' */
const appName = (app) => app[0].toUpperCase() + app.slice(1)

const isOn = (value) => value === true || value === 'true'

export default class AppIcons extends HTMLElement {
  #tabs
  #time
  #date
  #clock

  constructor() {
    super()

    this.attachShadow({ mode: 'open' })
    this.shadowRoot.adoptedStyleSheets = [sheet]
    this.shadowRoot.append(
      template(/* html */ `
        <div class="tabs" role="group" aria-label="Windows tucked away"></div>
        <nav class="ruler" aria-label="Apps">
          <ul id="app-icons"></ul>
          <p class="clock">
            <time class="time"></time>
            <span class="date"></span>
          </p>
        </nav>
      `).content
    )
    this.#tabs = this.shadowRoot.querySelector('.tabs')
    this.#time = this.shadowRoot.querySelector('.time')
    this.#date = this.shadowRoot.querySelector('.date')
    const list = this.shadowRoot.querySelector('ul')

    for (const app of Config.availableApps) {
      addTemplate(
        /* html */ `
          <li>
            <a href="#${app}" id="link-${app}">
              <app-icon img="${app}-app"></app-icon>
              <span class="link-name">${appName(app)}</span>
              <span class="notches"></span>
            </a>
          </li>
        `,
        list
      )
      const link = list.querySelector(`#link-${app}`)
      link.style.setProperty('--stock', `var(--stock-${app})`)
      const isTool = Config.tools.includes(app)
      if (isTool) link.role = 'button'
      link.addEventListener('click', (event) => {
        event.preventDefault()
        if (isTool) toggleMeasure()
        else this.createApp(app)
      })
    }

    onWindowsChange(() => this.#update())

    // reopen the windows that were open last time
    const order = loadOrder()
    for (const app of windowApps) {
      for (const state of loadWindows(`${app}-app`)) this.createApp(app, state)
    }
    restoreOrder(order)

    // show the about window on the very first start
    if (!storage.get('first-start')) {
      this.createApp('about', { x: square * 4, y: square * 4 }).fitOnScreen()
      storage.set('first-start', true)
    }

    storage.subscribe(({ key, value }) => {
      if (key === 'settings-autoHide')
        this.classList.toggle('auto-hide', isOn(value))
      if (key === 'measure') this.#update()
    })
    document.body.addEventListener('put-away', () =>
      this.shadowRoot.querySelector('#link-measure').focus()
    )
    document.body.addEventListener('last-window-closed', ({ target }) =>
      this.shadowRoot.querySelector(`#link-${target.app}`)?.focus()
    )
  }

  connectedCallback() {
    // apply the saved auto-hide setting (not in the constructor: custom
    // elements must not gain attributes there)
    this.classList.toggle('auto-hide', isOn(storage.get('settings-autoHide')))
    this.#update()
    this.#showTime()
    this.#clock ??= setInterval(() => this.#showTime(), 5000)
  }

  disconnectedCallback() {
    clearInterval(this.#clock)
    this.#clock = null
  }

  /**
   * Open a new window of an app
   * @param {string} app - e.g. 'memory'
   * @param {Object} [state] - of a saved window, see windows.js
   * @returns {AppWindow}
   */
  createApp(app, state) {
    const win = document.createElement(`${app}-app`)
    // position the window before it is connected
    win.state = state ?? this.#nextPosition(win.localName)
    document.body.append(win)

    if (!state) {
      win.fitOnScreen()
      win.focus({ preventScroll: true })
    }
    return win
  }

  #showTime() {
    const now = new Date()
    this.#time.textContent = now.toLocaleTimeString('sv-SE', {
      hour: '2-digit',
      minute: '2-digit'
    })
    this.#date.textContent = now.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    })
  }

  /**
   * Show how many windows each app has, and the tabs of those tucked away
   */
  #update() {
    for (const app of Config.availableApps) {
      const isTool = Config.tools.includes(app)
      const open = isTool ? Number(isMeasuring()) : countWindows(`${app}-app`)
      const link = this.shadowRoot.querySelector(`#link-${app}`)
      link.toggleAttribute('data-open', open > 0)
      link.title =
        open && !isTool ? `${appName(app)}: ${open} open` : appName(app)
      if (isTool) link.ariaPressed = open > 0
      const notches = link.querySelector('.notches')
      notches.replaceChildren(
        ...Array.from({ length: Math.min(open, maxNotches) }, () =>
          document.createElement('i')
        )
      )
    }

    const tabbed = tabbedWindows()
    // keep the tabs that stay, so a focused one keeps its focus
    const kept = tabbed.map((win) => {
      const tab = tabs.get(win) ?? this.#createTab(win)
      tab.querySelector('span').textContent = win.heading
      return tab
    })
    for (const tab of [...this.#tabs.children])
      if (!kept.includes(tab)) tab.remove()
    kept.forEach((tab, i) => {
      if (this.#tabs.children[i] !== tab)
        this.#tabs.insertBefore(tab, this.#tabs.children[i] ?? null)
    })
  }

  #createTab(win) {
    const tab = document.createElement('button')
    tab.type = 'button'
    tab.className = 'tab'
    tab.style.setProperty('--stock', `var(--stock-${win.app})`)
    addTo(tab, 'app-icon').setAttribute('img', win.localName)
    addTo(tab, 'span')
    tab.addEventListener('click', () => win.show())
    tabs.set(win, tab)
    return tab
  }

  /**
   * Starting position for a new window, offset by the number of open windows
   * of the same app
   * @param {string} tag - window element name
   * @returns {{x: number, y: number}}
   */
  #nextPosition(tag) {
    const position = square * (6 + countWindows(tag))
    return { x: position, y: position }
  }
}

// register element
customElements.define('app-icons', AppIcons)
