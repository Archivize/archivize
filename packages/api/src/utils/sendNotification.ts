import axios from 'axios'
import { logger } from './logger'

export type PushNotificationType = 'newsletter' | 'reminder' | 'rule'

const NTFY_BASE_URL = process.env.NTFY_BASE_URL?.replace(/\/$/, '') // trim trailing slash
const NTFY_TOKEN = process.env.NTFY_TOKEN // optional Bearer token for private ntfy server

interface NtfyMessage {
  topic: string // the ntfy topic (stored as the device token)
  title?: string
  body?: string
  data?: Record<string, string>
  type: PushNotificationType
}

// Map type to ntfy tags (emoji shortcuts)
const tagMap: Record<PushNotificationType, string> = {
  newsletter: 'newspaper',
  reminder: 'bell',
  rule: 'zap',
}

const sendNtfyNotification = async (msg: NtfyMessage): Promise<boolean> => {
  if (!NTFY_BASE_URL) {
    logger.info('[push] NTFY_BASE_URL not set — push notification skipped', {
      topic: msg.topic,
      type: msg.type,
    })
    return false
  }

  const url = `${NTFY_BASE_URL}/${encodeURIComponent(msg.topic)}`

  const headers: Record<string, string> = {
    'Content-Type': 'text/plain',
    Tags: tagMap[msg.type] || 'bell',
  }

  if (msg.title) headers['Title'] = msg.title
  if (NTFY_TOKEN) headers['Authorization'] = `Bearer ${NTFY_TOKEN}`

  // Attach click action URL if libraryItemId is in data
  if (msg.data?.libraryItemId) {
    headers['Click'] = `archivize://items/${msg.data.libraryItemId}`
  }

  try {
    await axios.post(url, msg.body || '', { headers, timeout: 5000 })
    logger.info('[push] ntfy notification sent', {
      topic: msg.topic,
      type: msg.type,
    })
    return true
  } catch (err) {
    logger.error('[push] ntfy send failed', { topic: msg.topic, err })
    return false
  }
}

interface PushMessage {
  notification?: { title?: string; body?: string }
  data?: Record<string, string>
}

export const sendPushNotification = async (
  userId: string,
  message: PushMessage & { token?: string },
  type: PushNotificationType
): Promise<string | undefined> => {
  if (!message.token) return undefined
  await sendNtfyNotification({
    topic: message.token,
    title: message.notification?.title,
    body: message.notification?.body,
    data: message.data,
    type,
  })
  return message.token
}

export const sendMulticastPushNotifications = async (
  userId: string,
  message: PushMessage & { tokens?: string[] },
  type: PushNotificationType
): Promise<undefined> => {
  const topics = message.tokens || []
  if (topics.length === 0) return undefined

  await Promise.allSettled(
    topics.map((topic) =>
      sendNtfyNotification({
        topic,
        title: message.notification?.title,
        body: message.notification?.body,
        data: message.data,
        type,
      })
    )
  )
  return undefined
}

export const sendBatchPushNotifications = async (
  messages: Array<
    PushMessage & {
      token?: string
      pushNotificationType?: PushNotificationType
    }
  >
): Promise<undefined> => {
  await Promise.allSettled(
    messages
      .filter((m) => m.token)
      .map((m) =>
        sendNtfyNotification({
          topic: m.token as string,
          title: m.notification?.title,
          body: m.notification?.body,
          data: m.data,
          type: m.pushNotificationType || 'newsletter',
        })
      )
  )
  return undefined
}
