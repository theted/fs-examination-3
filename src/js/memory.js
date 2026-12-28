/**
 * Memory game module
 */
import memoryCss from '../css/components/memory.css?inline'
import AppWindow from './appwindow.js'
import AppModal from './app-modal.js'
import htmlTemplate from './memory.html.js'
import { motionReduced, stylesheet, template } from './helpers.js'

const sheet = stylesheet(memoryCss)

const imgPath = '/image/memory/'
const hiddenTile = `${imgPath}0.png`
const maxPairs = 8
const revealTime = 1000 // ms a turned pair stays visible
const columns = 4

/** What is on the cards, in the order of the image files */
const pictures = [
  'octopus',
  'gramophone',
  'clock',
  'teacup',
  'rose',
  'scissors',
  'gentleman',
  'skull'
]

/** e.g. plural(1, 'pair') -> '1 pair', plural(3, 'guess', 'guesses') -> '3 guesses' */
const plural = (count, one, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`

/**
 * Randomize the order of an array, in place (Fisher-Yates)
 * @param {Array} array
 * @returns {Array} the same array
 */
const shuffle = (array) => {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[array[i], array[j]] = [array[j], array[i]]
  }
  return array
}

/** Two cards of each picture, shuffled */
const deal = (pairs) => {
  const images = Array.from({ length: pairs }, (_, i) => i + 1)
  return shuffle([...images, ...images])
}

/** Whether a saved value can be a deal: pictures 1 to n, two of each */
const isDeal = (tiles) => {
  if (!Array.isArray(tiles)) return false
  const pairs = tiles.length / 2
  if (!Number.isInteger(pairs) || pairs < 1 || pairs > maxPairs) return false
  return Array.from({ length: pairs }, (_, i) => i + 1).every(
    (image) => tiles.filter((tile) => tile === image).length === 2
  )
}

export default class MemoryApp extends AppWindow {
  #game = 0 // increases with every new game, so old timers can tell
  #pairs = maxPairs // pairs in a game
  #found = [] // the pictures of the pairs that are found
  #attempts = 0
  #turned = [] // tiles turned in the current guess
  #locked = false // while a wrong pair is showing
  #tilesElem
  #scoreElem
  #failsElem
  #accuracyElem

  constructor() {
    super()

    this._addStyles(sheet)
    this._contentElem.append(htmlTemplate.content.cloneNode(true))
    this.#tilesElem = this._contentElem.querySelector('.tiles')
    this.#scoreElem = this._contentElem.querySelector('#score')
    this.#failsElem = this._contentElem.querySelector('#fails')
    this.#accuracyElem = this._contentElem.querySelector('#accur')

    this.#tilesElem.addEventListener('click', (event) => {
      if (event.target.matches('img')) this.#turn(event.target)
    })

    // play with the keyboard: Enter or Space turns the focused tile
    this.#tilesElem.addEventListener('keydown', (event) => {
      if (
        (event.key === 'Enter' || event.key === ' ') &&
        event.target.matches('img')
      ) {
        event.preventDefault()
        this.#turn(event.target)
      }
      this.#step(event)
    })

    // the New game button, or the window's own icon, starts a new game
    this._contentElem
      .querySelector('.new-game')
      .addEventListener('click', () => this.newGame())
    this._iconElem.addEventListener('click', () => this.newGame())

    this.setTitle('Memory game')
    this.start()
  }

  /**
   * Start (or restart) the game
   * @param {number[]} [tiles] - the pictures in their places
   */
  start(tiles = deal(this.#pairs)) {
    this.#game++
    this.#found = []
    this.#attempts = 0
    this.#turned = []
    this.#locked = false
    this.#createTiles(tiles)
    this.#updateScore()
    this._saveView()
  }

  /** The game so far, to go on with it after a reload */
  get view() {
    if (this.#attempts === 0 || this.#remaining === 0) return null
    const images = [...this.#tilesElem.querySelectorAll('img')]
    return {
      tiles: images.map(({ dataset }) => Number(dataset.image)),
      found: this.#found,
      attempts: this.#attempts
    }
  }

  set view({ tiles, found, attempts }) {
    if (!isDeal(tiles) || !Array.isArray(found)) return
    const pairs = tiles.length / 2
    const images = [...new Set(found)].filter((n) => tiles.includes(n))
    if (images.length === pairs) return
    if (!Number.isInteger(attempts) || attempts < images.length) return

    this.#pairs = pairs
    this.start(tiles)
    this.#found = images
    this.#attempts = attempts
    for (const tile of this.#tilesElem.children) {
      if (!images.includes(Number(tile.dataset.image))) continue
      tile.src = `${imgPath}${tile.dataset.image}.png`
      tile.classList.add('face-up', 'matched', 'cleared')
      tile.tabIndex = -1
      this.#describe(tile)
    }
    this.#updateScore()
  }

  get #remaining() {
    return this.#pairs - this.#found.length
  }

  /**
   * Ask for the number of pairs and start a new game
   */
  async newGame() {
    const answer = await AppModal.prompt({
      title: 'New game',
      content: `How many pairs? (1–${maxPairs})`,
      action: 'Start',
      value: this.#pairs,
      type: 'number',
      min: 1,
      max: maxPairs
    })

    const pairs = parseInt(answer, 10)
    if (!(pairs >= 1)) return // dismissed, or not a number

    this.#pairs = Math.min(pairs, maxPairs)
    this.start()
  }

  /** @param {number[]} images */
  #createTiles(images) {
    const tiles = images.map((image) => {
      const tile = document.createElement('img')
      tile.src = hiddenTile
      tile.dataset.image = image
      tile.draggable = false
      tile.role = 'button'
      tile.tabIndex = 0
      return tile
    })
    const hadFocus = this.#tilesElem.matches(':focus-within')
    this.#tilesElem.replaceChildren(...tiles)
    tiles.forEach((tile) => this.#describe(tile))
    if (hadFocus) tiles[0].focus()
  }

  /**
   * Name a tile by its place, and by its picture only while that is showing
   * @param {HTMLImageElement} tile
   */
  #describe(tile) {
    const place = [...this.#tilesElem.children].indexOf(tile) + 1
    const picture = pictures[tile.dataset.image - 1]
    const { classList } = tile
    tile.alt = classList.contains('matched')
      ? `Tile ${place}: ${picture}, found`
      : `Tile ${place}: ${classList.contains('face-up') ? picture : 'face down'}`
  }

  /**
   * Arrow keys go from tile to tile
   * @param {KeyboardEvent} event
   */
  #step(event) {
    const steps = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -columns,
      ArrowDown: columns
    }
    if (!steps[event.key]) return
    event.preventDefault()
    const tiles = [...this.#tilesElem.querySelectorAll('img')]
    tiles[tiles.indexOf(event.target) + steps[event.key]]?.focus()
  }

  /**
   * Turn a tile face up; every second tile completes a guess
   * @param {HTMLImageElement} tile
   */
  #turn(tile) {
    // ignore matched tiles, the tile that is already turned, and turns while
    // a wrong pair is still showing
    if (
      this.#locked ||
      tile.classList.contains('matched') ||
      this.#turned.includes(tile)
    ) {
      return
    }

    tile.src = `${imgPath}${tile.dataset.image}.png`
    tile.classList.add('face-up')
    this.#describe(tile)
    this.#turned.push(tile)
    if (this.#turned.length < 2) return

    const pair = this.#turned
    this.#turned = []
    this.#attempts++

    if (pair[0].dataset.image === pair[1].dataset.image) this.#match(pair)
    else this.#miss(pair)
    this.#updateScore()
    this._saveView()
  }

  #match(pair) {
    for (const tile of pair) {
      tile.classList.add('matched', 'success')
      tile.tabIndex = -1
      this.#describe(tile)
    }

    this.#found.push(Number(pair[0].dataset.image))
    this.#later(() => {
      for (const tile of pair) {
        tile.classList.replace('success', 'cleared')
      }
      // (the last pairs can be cleared at almost the same time)
      if (this.#remaining === 0 && this.#tilesElem.querySelector('img'))
        this.#gameCompleted()
    })
  }

  #miss(pair) {
    // show the wrong pair for a moment before turning it back
    this.#locked = true
    pair.forEach((tile) => tile.classList.add('failure'))
    this.#later(() => {
      for (const tile of pair) {
        tile.src = hiddenTile
        tile.classList.remove('failure', 'face-up')
        this.#describe(tile)
      }
      this.#locked = false
    })
  }

  /**
   * Run after the reveal time, unless a new game has started by then
   * @param {Function} callback
   */
  #later(callback) {
    const game = this.#game
    setTimeout(() => {
      if (game === this.#game) callback()
    }, revealTime)
  }

  #updateScore() {
    const matches = this.#found.length
    this.#scoreElem.textContent = this.#remaining
    this.#failsElem.textContent = this.#attempts - matches
    this.#accuracyElem.textContent = this.#attempts
      ? `${Math.round((matches / this.#attempts) * 100)} %`
      : '–'
  }

  #gameCompleted() {
    const hadFocus = this.#tilesElem.matches(':focus-within')
    this.#tilesElem.replaceChildren(
      template(/* html */ `
        <div class="done">
          <h1>All pairs found</h1>
          <p>${plural(this.#pairs, 'pair')} in ${plural(this.#attempts, 'guess', 'guesses')}</p>
          <button class="button primary" type="button">Play again</button>
        </div>
      `).content
    )
    const again = this.#tilesElem.querySelector('button')
    again.addEventListener('click', () => {
      this.start()
      this.#tilesElem.querySelector('img').focus()
    })
    if (hadFocus) again.focus()
    this.#celebrate()
  }

  /**
   * Let snippets of card rain down once
   */
  #celebrate() {
    if (motionReduced()) return
    const { width, height } = this._contentElem.getBoundingClientRect()
    const colors = ['red', 'yellow', 'blue', 'pink', 'lilac', 'orange']
    const snippets = document.createElement('div')
    snippets.className = 'snippets'
    snippets.ariaHidden = 'true'
    this._contentElem.append(snippets)

    const falls = Array.from({ length: 30 }, (_, i) => {
      const snippet = snippets.appendChild(document.createElement('i'))
      snippet.style.background = `var(--card-${colors[i % colors.length]})`
      snippet.style.left = `${Math.random() * width}px`
      const turn = Math.random() * 900 - 450
      const drift = Math.random() * 90 - 45
      return snippet.animate(
        [
          { transform: `translate(0, -30px) rotate(${turn / 4}deg)` },
          {
            transform: `translate(${drift}px, ${height + 30}px) rotate(${turn}deg)`
          }
        ],
        {
          duration: 1300 + Math.random() * 1100,
          delay: Math.random() * 350,
          easing: 'cubic-bezier(0.3, 0.1, 0.6, 1)',
          fill: 'both'
        }
      ).finished
    })
    // (cancelled if the window is closed meanwhile)
    Promise.allSettled(falls).then(() => snippets.remove())
  }
}

// register element
customElements.define('memory-app', MemoryApp)
