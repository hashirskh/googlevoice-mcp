import type { Page } from 'playwright'
import { SafeSender, number, sameText, suggestionNumber, chipNumber, type SendUI } from './safe-send.js'
import { existsSync, mkdirSync, writeFileSync, unlinkSync, openSync, closeSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
const stateDir = process.env.GOOGLEVOICE_STATE_DIR ?? join(homedir(), '.local', 'share', 'googlevoice')
const stopFile = join(stateDir, 'send-stopped')
const sender = new SafeSender(sendClickMayHaveOccurred => {
  mkdirSync(stateDir, { recursive: true })
  const fd = openSync(stopFile, 'wx')
  try {
    writeFileSync(fd, JSON.stringify({
      version: 1, createdAt: new Date().toISOString(), sendClickMayHaveOccurred,
      outcome: sendClickMayHaveOccurred ? 'uncertain_or_send_error' : 'aborted_before_send',
      reviewRequired: true,
    }) + '\n')
  } finally { closeSync(fd) }
})
export const CHIP_SELECTOR = '[aria-label="Select recipients"] mat-chip-row'
const REMOVE_CHIP = '[gv-test-id="chip-item-remove"]'
export const chipNumbers = async (p: Page) => {
  // Browser evaluation returns data only. Imported helpers execute in Node.
  const labels = await p.locator(CHIP_SELECTOR).evaluateAll((chips, removeSelector) =>
    chips.map(chip => chip.querySelector(removeSelector)?.getAttribute('aria-label') ?? ''), REMOVE_CHIP)
  return labels.map(chipNumber)
}

import { SELECTORS } from './selectors.js'
import { navigateToMessages, navigateToConversation, VOICE_MESSAGES_URL } from './browser.js'
import type { SmsConversation, SmsMessage } from './types.js'

export async function listSms(
  page: Page,
  options: { filter: 'all' | 'unread'; limit: number },
): Promise<SmsConversation[]> {
  await navigateToMessages(page)

  await page.waitForSelector(SELECTORS.CONVERSATION_ITEM, { timeout: 10000 })

  // First pass: extract visible data and conversation IDs from all items.
  // Uses history.pushState interception to capture the conversation URL
  // without actually navigating — this avoids marking unread conversations as read.
  const rawItems = await page.$$eval(SELECTORS.CONVERSATION_ITEM, (els, sel) => {
    return els.map(el => {
      const container = el.querySelector(sel.clickable)
      const isUnread = !container?.classList.contains(sel.readClass)
      const contact = el.querySelector(sel.contact)?.textContent?.trim() || ''
      const snippet = el.querySelector(sel.snippet)?.textContent?.trim() || ''
      const timestamp = el.querySelector(sel.timestamp)?.textContent?.trim() || ''
      return { contact, snippet, timestamp, isUnread }
    })
  }, {
    clickable: SELECTORS.CONVERSATION_CLICKABLE,
    readClass: SELECTORS.CONVERSATION_READ_CLASS,
    contact: SELECTORS.CONVERSATION_CONTACT,
    snippet: SELECTORS.CONVERSATION_SNIPPET,
    timestamp: SELECTORS.CONVERSATION_TIMESTAMP,
  })

  // Filter and limit
  const filtered = rawItems
    .map((item, index) => ({ ...item, index }))
    .filter(item => options.filter === 'all' || item.isUnread)
    .slice(0, options.limit)

  // Read attributes only: clicking a thread can mark an unread message as read.
  const ids = await page.$$eval(SELECTORS.CONVERSATION_ITEM, els => els.map(el => {
    const href = el.querySelector('a[href]')?.getAttribute('href')
    if (href) return new URL(href, location.href).searchParams.get('itemId') || ''
    return el.getAttribute('data-item-id') || el.getAttribute('data-thread-id') || ''
  }))
  const conversations = filtered.map(item => ({ conversationId: ids[item.index] || '', contact: item.contact, lastMessage: item.snippet, lastTimestamp: item.timestamp, isUnread: item.isUnread }))

  return conversations
}

export async function readConversation(
  page: Page,
  conversationId: string,
  limit: number,
  filter: 'all' | 'unread' = 'all',
): Promise<SmsMessage[]> {
  if (filter === 'unread') {
    const unreadConversations = await listSms(page, { filter: 'unread', limit: 50 })
    const isUnread = unreadConversations.some(c => c.conversationId === conversationId)
    if (!isUnread) return []
  }

  await navigateToConversation(page, conversationId)

  await page.waitForSelector(SELECTORS.MESSAGE_BUBBLE, { timeout: 10000 })

  const bubbles = await page.$$(SELECTORS.MESSAGE_BUBBLE)
  const messages: SmsMessage[] = []

  const start = Math.max(0, bubbles.length - limit)
  for (let i = start; i < bubbles.length; i++) {
    const bubble = bubbles[i]

    const text = await bubble
      .$(SELECTORS.MESSAGE_TEXT)
      .then(el => el?.innerText() ?? '')
      .catch(() => '')

    const timestamp = await bubble
      .$(SELECTORS.MESSAGE_TIMESTAMP)
      .then(el => el?.innerText() ?? '')
      .catch(() => '')

    const isInbound = await bubble
      .$(SELECTORS.MESSAGE_INCOMING)
      .then(el => el !== null)
      .catch(() => false)

    const sender = isInbound ? 'contact' : 'me'

    messages.push({
      conversationId,
      sender,
      text: text.trim(),
      timestamp: timestamp.trim(),
      isUnread: false,
      isInbound,
    })
  }

  return messages
}


export async function sendSms(page: Page, phoneNumber: unknown, text: unknown): Promise<string> {
  number(phoneNumber)
  if (process.env.GOOGLEVOICE_ALLOW_WRITES !== '1' || process.env.GOOGLEVOICE_LIVE_CHIPS_VERIFIED !== '1') throw new Error('Sending disabled: setup and live recipient-chip verification required')
  if (existsSync(stopFile)) throw new Error('Sending stopped: previous attempt requires human review; never automatically retry')
  const id = await sender.send(createSendUI(page, phoneNumber as string, text as string), phoneNumber, text)
  unlinkSync(stopFile)
  return id
}

export async function previewSms(page: Page, phoneNumber: unknown, text: unknown): Promise<void> {
  await sender.preview(createSendUI(page, phoneNumber as string, text as string), phoneNumber, text)
}

export async function checkSendError(page: Page): Promise<void> {
  const status = await page.locator('gv-message-list, [role="alert"], [role="status"], mat-snack-bar-container, .error').allTextContents()
  const match = status.join(' ').replace(/\u00a0/g, ' ').match(/Message not delivered\.(?:\s+You[’']ve sent too many messages\.?)?|You[’']ve sent too many messages\.?|not delivered|too many messages|failed to send|unable to send|couldn.t send|could not send|try again/i)
  if (match) throw new Error('Google Voice reports: ' + match[0])
}

function verifyComposer({ chipSelector, removeSelector, recipientSelector, composeSelector, sendSelector, expectedPhone, expectedText, submit }: {
  chipSelector: string; removeSelector: string; recipientSelector: string;
  composeSelector: string; sendSelector: string; expectedPhone: string; expectedText: string; submit: boolean;
}) {
  // This function is serialized into Chrome. Keep all of its dependencies local.
  const digits = (s: string) => { const d = s.replace(/\D/g, ''); return d.length === 10 ? '1' + d : d }
  const chips = Array.from(document.querySelectorAll(chipSelector))
  const extra = Array.from(document.querySelectorAll(recipientSelector)) as HTMLInputElement[]
  const inputs = document.querySelectorAll(composeSelector)
  const buttons = document.querySelectorAll(sendSelector)
  const label = (chips[0]?.querySelector(removeSelector)?.getAttribute('aria-label') ?? '')
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '').replace(/\u00a0/g, ' ')
  const phone = /^Remove (\+?[\d() .-]+)\?$/.exec(label)?.[1] ?? ''
  if (chips.length !== 1 || digits(phone) !== expectedPhone || extra.some(i => i.value.trim()) || inputs.length !== 1 ||
      (inputs[0] as HTMLTextAreaElement).value.replace(/\r\n/g, '\n') !== expectedText.replace(/\r\n/g, '\n') ||
      buttons.length !== 1 || (buttons[0] as HTMLButtonElement).disabled) {
    throw new Error('Final recipient/text/button verification failed')
  }
  if (submit) (buttons[0] as HTMLButtonElement).click()
}

export function createSendUI(page: Page, phoneNumber: string, text: string): SendUI {
  const chips = page.locator(CHIP_SELECTOR)
  const composer = page.locator(SELECTORS.COMPOSE_INPUT)
  const recipient = page.locator(SELECTORS.RECIPIENT_FIELDS)
  const outgoing = page.locator('.message-row.outgoing .subject-content-container.bubble')
  let beforeCount = 0
  const verify = async (submit: boolean) => page.evaluate(verifyComposer, {
    chipSelector: CHIP_SELECTOR, removeSelector: REMOVE_CHIP, recipientSelector: SELECTORS.RECIPIENT_FIELDS,
    composeSelector: SELECTORS.COMPOSE_INPUT, sendSelector: SELECTORS.SEND_BUTTON,
    expectedPhone: number(phoneNumber), expectedText: text, submit,
  })
  const ui: SendUI = {
    async snapshot() {
      const inputs = await recipient.all()
      const texts = await composer.all()
      return { chips: await chipNumbers(page), recipient: (await Promise.all(inputs.map(i => i.inputValue()))).join(''), text: (await Promise.all(texts.map(i => i.inputValue()))).join('') }
    },
    async open() { await navigateToMessages(page); await page.locator(SELECTORS.NEW_CONVERSATION_BUTTON).click({ timeout: 5000 }) },
    async add(phone) {
      await page.locator(SELECTORS.RECIPIENT_INPUT).fill(phone)
      const suggestion = page.locator('.send-to-label')
      await suggestion.waitFor({ timeout: 5000 })
      if (suggestionNumber(await suggestion.innerText()) !== number(phone)) throw new Error('Recipient suggestion mismatch')
      await suggestion.click()
      await chips.first().waitFor({ state: 'visible', timeout: 5000 })
      // The chip can appear before Google finishes populating its number label.
      await page.waitForFunction(({ chipSelector, removeSelector }) => {
        const selected = document.querySelectorAll(chipSelector)
        if (selected.length !== 1) throw new Error('Extra or missing recipient while loading')
        const label = (selected[0].querySelector(removeSelector)?.getAttribute('aria-label') ?? '')
          .replace(/[\u202A-\u202E\u2066-\u2069]/g, '').replace(/\u00a0/g, ' ')
        return /^Remove (\+?[\d() .-]+)\?$/.exec(label)?.[1]?.trim()
      }, { chipSelector: CHIP_SELECTOR, removeSelector: REMOVE_CHIP }, { timeout: 5000 })
    },
    async fill(message) { beforeCount = await outgoing.count(); await composer.fill(message) },
    async error() { await checkSendError(page) },
    async verify() { await verify(false) },
    async clickOnce() { await verify(true) },
    async confirmed(phone, message) {
      const intendedThread = (url: URL) => {
        const id = url.searchParams.get('itemId') ?? ''
        return url.origin === 'https://voice.google.com' && /^t\.\+?\d{10,11}$/.test(id) && number(id.slice(2)) === number(phone)
      }
      await page.waitForURL(intendedThread, { timeout: 12000 }).catch(async () => {
        await checkSendError(page)
        throw new Error('Intended one-to-one conversation unconfirmed')
      })
      const id = new URL(page.url()).searchParams.get('itemId') || ''
      if (!/^t\.\+?\d+$/.test(id) || number(id.slice(2)) !== number(phone)) throw new Error('Intended one-to-one conversation unconfirmed')
      await outgoing.nth(beforeCount).waitFor({ state: 'visible', timeout: 12000 }).catch(async () => {
        await checkSendError(page)
        throw new Error('No outgoing message appeared after Send')
      })
      if (!intendedThread(new URL(page.url()))) throw new Error('Conversation changed after Send')
      if (!sameText(await outgoing.last().innerText({ timeout: 3000 }), message)) throw new Error('Submitted message not visible')
      if (await composer.inputValue()) throw new Error('Composer did not clear')
      return id
    },
    async abandon() {
      if (await composer.count() === 1) await composer.fill('')
      const removals = chips.locator(REMOVE_CHIP)
      const count = await removals.count()
      for (let index = 0; index < count; index++) await removals.first().click({ timeout: 5000 })
      const fields = await recipient.all()
      for (const field of fields) await field.fill('')
      await page.goto(VOICE_MESSAGES_URL, { waitUntil: 'load' })
    },
    async refresh() { await page.goto(VOICE_MESSAGES_URL, { waitUntil: 'load' }) },
    async wait(ms) { await page.waitForTimeout(ms) },
  }
  return ui
}

export async function replySms(_page: Page, _conversationId: string, _text: string): Promise<void> {
  throw new Error('Reply disabled: use a separately authorized single phone number through guarded send')
}

export async function markAsRead(
  page: Page,
  conversationId: string,
): Promise<void> {
  await navigateToConversation(page, conversationId)
  await page.waitForTimeout(1000)

  try {
    const moreBtn = await page.$(SELECTORS.MORE_OPTIONS_BUTTON)
    if (moreBtn) {
      await moreBtn.click()
      await page.waitForTimeout(500)
      const markReadBtn = await page.$(SELECTORS.MARK_READ_OPTION)
      if (markReadBtn) {
        await markReadBtn.click()
      } else {
        await page.keyboard.press('Escape')
      }
    }
  } catch {
    // Opening the conversation already marked it as read
  }
}

