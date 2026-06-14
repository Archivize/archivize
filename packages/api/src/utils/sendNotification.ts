import { logger } from './logger'

export type PushNotificationType = 'newsletter' | 'reminder' | 'rule'

// Firebase Cloud Messaging has been removed.
// Push notifications are a no-op until a self-hosted push provider is configured.
// To re-enable: implement these functions using a provider like ntfy, Gotify, or web push.

export const sendPushNotification = async (
  userId: string,
  _message: unknown,
  type: PushNotificationType
): Promise<string | undefined> => {
  logger.info('[push] FCM removed — push notification not sent', { userId, type })
  return undefined
}

export const sendMulticastPushNotifications = async (
  userId: string,
  _message: unknown,
  type: PushNotificationType
): Promise<undefined> => {
  logger.info('[push] FCM removed — multicast push not sent', { userId, type })
  return undefined
}

export const sendBatchPushNotifications = async (
  _messages: unknown[]
): Promise<undefined> => {
  logger.info('[push] FCM removed — batch push not sent')
  return undefined
}
