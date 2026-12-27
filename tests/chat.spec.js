import { test } from '@playwright/test'
import { expect, openDesktop, trackErrors } from './helpers.js'

// The chat is hidden while there is no chat server, but its code is kept.
// These tests open it directly, talking to a fake WebSocket that echoes
// every message back, like the course server did.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.WebSocket = class extends EventTarget {
      send(payload) {
        const { data, username } = JSON.parse(payload)
        const echo = JSON.stringify({ type: 'message', data, username })
        setTimeout(() =>
          this.dispatchEvent(new MessageEvent('message', { data: echo }))
        )
      }

      close() {}
    }
  })
  await openDesktop(page)
})

const openChat = (page) =>
  page.evaluate(() => {
    const chat = document.createElement('chat-app')
    chat.setAttribute('x', 40)
    chat.setAttribute('y', 40)
    document.body.append(chat)
  })

test('asks for a username, then sends and shows messages', async ({ page }) => {
  const errors = trackErrors(page)
  await openChat(page)

  await page.locator('app-modal input').fill('tester')
  await page.locator('app-modal input').press('Enter')

  const input = page.locator('chat-app textarea')
  await input.fill('Hello <b>world</b>')
  await input.press('Shift+Enter')
  await input.pressSequentially('second line')
  await input.press('Enter')

  const message = page.locator('chat-app .message').last()
  await expect(message.locator('.user')).toHaveText('tester')
  // shown as text: no HTML injection
  await expect(message.locator('.text')).toHaveText(
    'Hello <b>world</b>\nsecond line'
  )
  await expect(message.locator('.text b')).toHaveCount(0)
  await expect(input).toHaveValue('')
  expect(errors).toEqual([])
})

test('remembers the username and the latest messages', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('username', 'tester'))
  await openChat(page)
  await page.locator('chat-app textarea').fill('Saved for later')
  await page.locator('chat-app textarea').press('Enter')
  await expect(page.locator('chat-app .message .text')).toHaveText([
    'Saved for later'
  ])

  await page.reload()
  await openChat(page)

  await expect(page.locator('app-modal')).toHaveCount(0)
  await expect(page.locator('chat-app .message .text')).toHaveText([
    'Saved for later'
  ])
})

/** Hand the chat window a raw message, as if the server sent it */
const receive = (page, payload) =>
  page.evaluate(
    (data) =>
      window.chatSocket.dispatchEvent(new MessageEvent('message', { data })),
    typeof payload === 'string' ? payload : JSON.stringify(payload)
  )

/** A WebSocket the test controls: it only opens when told to */
const controlledSocket = (page) =>
  page.evaluate(() => {
    window.WebSocket = class extends EventTarget {
      static OPEN = 1
      readyState = 0
      sent = []

      constructor() {
        super()
        window.chatSocket = this
      }

      send(payload) {
        this.sent.push(payload)
      }

      close() {}
    }
  })

test('only short plain-text messages are accepted', async ({ page }) => {
  const errors = trackErrors(page)
  await page.evaluate(() => localStorage.setItem('username', 'tester'))
  await controlledSocket(page)
  await openChat(page)

  await receive(page, 'not json')
  await receive(page, 'null')
  await receive(page, { type: 'heartbeat', data: '', username: 'Server' })
  await receive(page, { type: 'message', data: { a: 1 }, username: 'x' })
  await receive(page, { type: 'message', data: 'no name' })
  await receive(page, {
    type: 'message',
    data: 'a'.repeat(50_000),
    username: 'b'.repeat(5_000)
  })

  const messages = page.locator('chat-app .message')
  await expect(messages).toHaveCount(1)
  const lengths = await messages.evaluate((el) => [
    el.querySelector('.text').textContent.length,
    el.querySelector('.user').textContent.length
  ])
  expect(lengths).toEqual([2000, 60])
  expect(errors).toEqual([])
})

test('a busy channel keeps the latest 100 messages on screen', async ({
  page
}) => {
  await page.evaluate(() => localStorage.setItem('username', 'tester'))
  await controlledSocket(page)
  await openChat(page)

  await page.evaluate(() => {
    for (let i = 1; i <= 130; i++) {
      const data = JSON.stringify({
        type: 'message',
        data: `message ${i}`,
        username: 'x'
      })
      window.chatSocket.dispatchEvent(new MessageEvent('message', { data }))
    }
  })

  const texts = page.locator('chat-app .message .text')
  await expect(texts).toHaveCount(100)
  await expect(texts.last()).toHaveText('message 130')
})

test('a message stays in the input until the chat is connected', async ({
  page
}) => {
  const errors = trackErrors(page)
  await page.evaluate(() => localStorage.setItem('username', 'tester'))
  await controlledSocket(page)
  await openChat(page)

  const input = page.locator('chat-app textarea')
  await input.fill('Too early')
  await input.press('Enter')
  await expect(page.locator('chat-app .message .text')).toHaveText([
    'Not connected, so the message is not sent yet'
  ])
  await expect(input).toHaveValue('Too early')

  await page.evaluate(() => {
    window.chatSocket.readyState = 1
  })
  await input.press('Enter')
  await expect(input).toHaveValue('')
  expect(await page.evaluate(() => window.chatSocket.sent.length)).toBe(1)
  expect(errors).toEqual([])
})
