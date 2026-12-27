/**
 * Chat module. Hidden from the dock while Config.chatHost is null.
 */
import chatCss from '../css/components/chat.css?inline'
import AppWindow from './appwindow.js'
import AppModal from './app-modal.js'
import storage from './storage.js'
import Config from './config.js'
import { addTo, stylesheet, timeStamp } from './helpers.js'
import htmlTemplate from './chat.html.js'

const sheet = stylesheet(chatCss)
const maxNameLength = 60
const retryDelays = [1000, 2000, 5000, 15000, 30000] // ms between attempts

const isText = (value) => typeof value === 'string'

/**
 * Read a message from the server. Anyone can send anything to a chat, so only
 * plain text of a sensible length gets through.
 * @param {*} payload - what the WebSocket received
 * @returns {{text: string, user: string}|null} null for heartbeats and junk
 */
const readMessage = (payload) => {
  try {
    const { type, data, username } = JSON.parse(payload)
    if (type !== 'message' || !isText(data) || !isText(username)) return null
    return {
      text: data.slice(0, Config.maxChatMessageLength),
      user: username.slice(0, maxNameLength)
    }
  } catch {
    return null
  }
}

export default class ChatApp extends AppWindow {
  #connection = null
  #attempts = 0 // failed connection attempts in a row
  #retry // timer of the next attempt
  #username = null
  #messages // saved messages: [{ time, user, text }]
  #messagesElem
  #input

  constructor() {
    super()

    this._addStyles(sheet)
    this._contentElem.append(htmlTemplate.content.cloneNode(true))
    this.#messagesElem = this.shadowRoot.querySelector('.chat-messages')
    this.#input = this.shadowRoot.querySelector('textarea')
    this.#input.maxLength = Config.maxChatMessageLength
    this.setTitle('Live chat')

    // show the messages saved from earlier sessions
    this.#messages = (storage.getList('messages') ?? []).filter(
      (message) => isText(message?.text) && isText(message.user)
    )
    for (const { text, user, time } of this.#messages) {
      this.#displayMessage(text, user, time)
    }

    this.shadowRoot
      .querySelector('.chat-controls button')
      .addEventListener('click', () => this.sendMessage(this.#input.value))

    // Enter sends, Shift+Enter starts a new line
    this.#input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        this.sendMessage(this.#input.value)
      }
    })
  }

  connectedCallback() {
    super.connectedCallback()

    if (!this.#connection) {
      this.#requireUsername()
      this.#connect()
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    clearTimeout(this.#retry)
    this.#connection?.close()
  }

  /**
   * Send a message to the server. The text stays in the input until it is
   * really on its way.
   * @param {string} text
   */
  async sendMessage(text) {
    if (!text.trim()) return
    if (!this.#username && !(await this.#requireUsername())) return

    if (this.#connection.readyState !== WebSocket.OPEN) {
      this.#notice('Not connected, so the message is not sent yet')
      return
    }

    this.#connection.send(
      JSON.stringify({
        type: 'message',
        data: text,
        username: this.#username,
        channel: Config.defaultChatChannel,
        key: Config.chatKey
      })
    )
    this.#input.value = ''
  }

  /**
   * Use the saved username, or ask for one
   * @returns {Promise<string|null>} null if the question was dismissed
   */
  async #requireUsername() {
    this.#username =
      storage.get('username') ??
      (await AppModal.prompt({
        content: 'Pick a username for the chat',
        placeholder: 'Username',
        action: 'Save'
      }))

    if (this.#username) storage.set('username', this.#username)
    return this.#username
  }

  /**
   * Connect, and keep trying while the window is open
   */
  #connect() {
    const connection = new WebSocket(Config.chatHost)
    this.#connection = connection

    connection.addEventListener('open', () => {
      if (this.#attempts > 0) this.#notice('Connected again')
      this.#attempts = 0
    })

    // show chat messages as they arrive (the server also sends heartbeats)
    connection.addEventListener('message', (event) => {
      const message = readMessage(event.data)
      if (message) this.#addMessage(message.text, message.user)
    })

    connection.addEventListener('close', () => {
      if (!this.isConnected) return
      if (this.#attempts === 0)
        this.#notice('Cannot reach the chat server, trying again')
      const delay = retryDelays[this.#attempts] ?? retryDelays.at(-1)
      this.#attempts++
      this.#retry = setTimeout(() => this.#connect(), delay)
    })
  }

  /** A line from the chat itself, not saved with the messages */
  #notice(text) {
    this.#displayMessage(text, 'Chat', timeStamp())
  }

  /**
   * Show a message and keep the latest ones for next time
   */
  #addMessage(text, user, time = timeStamp()) {
    this.#displayMessage(text, user, time)

    this.#messages = [...this.#messages, { time, user, text }].slice(
      -Config.maxChatMessages
    )
    storage.setJSON('messages', this.#messages)
  }

  #displayMessage(text, user, time) {
    const message = addTo(this.#messagesElem, 'p', '', 'message')
    message.classList.toggle('own', user === storage.get('username'))
    addTo(message, 'span', user, 'user')
    // set as text (line breaks kept by CSS), so messages can't inject HTML
    addTo(message, 'span', text, 'text')
    addTo(message, 'span', time, 'time')

    // a busy channel must not fill up the page
    while (this.#messagesElem.childElementCount > Config.maxChatMessages)
      this.#messagesElem.firstElementChild.remove()

    // scroll to the newest message
    this.#messagesElem.scrollTop = this.#messagesElem.scrollHeight
  }
}

// register element
customElements.define('chat-app', ChatApp)
