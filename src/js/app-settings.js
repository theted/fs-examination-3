/**
 * Settings module: background, theme and options
 */
import settingsCss from '../css/components/settings.css?inline'
import AppWindow from './appwindow.js'
import storage from './storage.js'
import htmlTemplate from './app-settings.html.js'
import Config from './config.js'
import { currentBackground, setBackground } from './background.js'
import { addTemplate, stylesheet } from './helpers.js'

const sheet = stylesheet(settingsCss)
const imgPath = '/image/backgrounds/'

/** e.g. 'dark' -> 'Dark' */
const label = (name) => name[0].toUpperCase() + name.slice(1)

export default class SettingsApp extends AppWindow {
  constructor() {
    super()

    this._addStyles(sheet)
    this._contentElem.append(htmlTemplate.content.cloneNode(true))

    this.setTitle('Settings')
    this.#setupBackgrounds()
    this.#setupThemes()
    this.#setupOptions()
    this.#setupTabs()
  }

  connectedCallback() {
    super.connectedCallback()
    this.#showSelected()
  }

  /**
   * Set and save the desktop background
   * @param {string} background - a mat, or the path of a photo
   */
  setBackground(background) {
    setBackground(background)
    this.#showSelected()
  }

  /**
   * Set and save the theme
   * @param {string} theme
   */
  setTheme(theme) {
    document.documentElement.dataset.theme = theme
    storage.set('setting-theme', theme)
    this.#showSelected()
  }

  /**
   * Mark the current background and theme
   */
  #showSelected() {
    const background = currentBackground()
    const { theme } = document.documentElement.dataset
    for (const button of this.shadowRoot.querySelectorAll('.background')) {
      button.ariaPressed = button.dataset.background === background
    }
    for (const button of this.shadowRoot.querySelectorAll('.theme')) {
      button.ariaPressed = button.dataset.theme === theme
    }
  }

  #setupTabs() {
    const tabs = [...this.shadowRoot.querySelectorAll('[role="tab"]')]
    const show = (id) => {
      for (const tab of tabs) {
        const selected = tab.dataset.tab === id
        tab.ariaSelected = selected
        tab.tabIndex = selected ? 0 : -1
      }
      for (const section of this.shadowRoot.querySelectorAll('section')) {
        section.classList.toggle('hidden', section.id !== id)
      }
    }

    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => show(tab.dataset.tab))
      // left and right go from tab to tab
      tab.addEventListener('keydown', ({ key }) => {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[key]
        if (!by) return
        const next = tabs[(i + by + tabs.length) % tabs.length]
        show(next.dataset.tab)
        next.focus()
      })
    })

    show('backgrounds')
  }

  #setupBackgrounds() {
    const add = (parent, background, content) => {
      addTemplate(
        /* html */ `
          <button class="background" type="button" data-background="${background}">
            ${content}
          </button>
        `,
        parent
      )
      parent.lastElementChild.addEventListener('click', () =>
        this.setBackground(background)
      )
    }

    const mats = this.shadowRoot.querySelector('.mats')
    for (const mat of Config.availableMats) {
      const name = label(mat.replace('mat-', ''))
      add(mats, mat, `<span class="mat ${mat}"></span>${name}`)
    }

    const photos = this.shadowRoot.querySelector('.photos')
    for (let i = 0; i < Config.numBackgroundImages; i++) {
      // the path, not the absolute URL, so it survives a new host
      const src = `${imgPath}${i}.jpg`
      add(photos, src, `<img src="${src}" alt="Photo ${i + 1}" loading="lazy">`)
    }
  }

  #setupThemes() {
    const themes = this.shadowRoot.querySelector('#themes')
    for (const theme of Config.availableThemes) {
      addTemplate(
        /* html */ `
          <button class="theme" type="button" data-theme="${theme}">
            <span class="preview"><i></i><i></i></span>
            ${label(theme)}
          </button>
        `,
        themes
      )
      themes.lastElementChild.addEventListener('click', () =>
        this.setTheme(theme)
      )
    }
  }

  #setupOptions() {
    const options = this.shadowRoot.querySelector('#options')
    for (const [option, text] of Object.entries(Config.availableOptions)) {
      const checked = storage.get(`settings-${option}`) === 'true'
      addTemplate(
        /* html */ `
          <label class="option">
            <input type="checkbox" role="switch" name="${option}" ${checked ? 'checked' : ''}>
            ${text}
          </label>
        `,
        options
      )

      // save & publish the value when it changes
      options
        .querySelector(`input[name="${option}"]`)
        .addEventListener('change', (event) =>
          storage.publish(`settings-${option}`, event.target.checked)
        )
    }
  }
}

// register element
customElements.define('settings-app', SettingsApp)
