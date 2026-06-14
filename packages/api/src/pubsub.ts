import express from 'express'
import { RuleEventType } from './entity/rule'
import { ReportType } from './generated/graphql'
import {
  enqueueProcessYouTubeVideo,
  enqueueThumbnailJob,
  enqueueTriggerRuleJob,
} from './utils/createTask'
import { logger } from './utils/logger'
import { isYouTubeVideoURL } from './utils/youtube'

export type EntityEvent = { id: string }

export const createPubSubClient = (): PubsubClient => {
  return {
    userCreated: (
      userId: string,
      email: string,
      name: string,
      username: string
    ): Promise<void> => {
      logger.info('[pubsub] userCreated', { userId, email, name, username })
      return Promise.resolve()
    },
    entityCreated: async <T extends EntityEvent>(
      type: EntityType,
      data: T,
      userId: string
    ): Promise<void> => {
      // queue trigger rule job
      await enqueueTriggerRuleJob({
        ruleEventType: `${type.toUpperCase()}_CREATED` as RuleEventType,
        data,
        userId,
      })

      if (type === EntityType.ITEM) {
        // if (await findGrantedFeatureByName(FeatureName.AISummaries, userId)) {
        // await enqueueAISummarizeJob({
        //   userId,
        //   libraryItemId,
        // })
        // }

        const isItemWithURL = (data: any): data is { originalUrl: string } => {
          return 'originalUrl' in data
        }

        if (isItemWithURL(data) && isYouTubeVideoURL(data['originalUrl'])) {
          await enqueueProcessYouTubeVideo({
            userId,
            libraryItemId: data.id,
          })
        }

        const hasThumbnail = (
          data: any
        ): data is { thumbnail: string | null } => {
          return 'thumbnail' in data
        }

        // we don't want to create thumbnail for imported pages and pages that already have thumbnail
        if (!hasThumbnail(data) || !data.thumbnail) {
          try {
            // create a task to update thumbnail and pre-cache all images
            const job = await enqueueThumbnailJob(userId, data.id)
            logger.info('Thumbnail job created', { id: job?.id })
          } catch (e) {
            logger.error('Failed to enqueue thumbnail job', e)
          }
        }
      }
    },
    entityUpdated: async <T extends EntityEvent>(
      type: EntityType,
      data: T,
      userId: string
    ): Promise<void> => {
      // queue trigger rule job
      await enqueueTriggerRuleJob({
        userId,
        ruleEventType: `${type.toUpperCase()}_UPDATED` as RuleEventType,
        data,
      })
    },
    entityDeleted: async (
      type: EntityType,
      id: string,
      userId: string
    ): Promise<void> => {
      logger.info(`entityDeleted: ${type} ${id} ${userId}`)
      await Promise.resolve()
    },
    reportSubmitted: (
      submitterId: string,
      itemUrl: string,
      reportType: ReportType[],
      reportComment: string
    ): Promise<void> => {
      logger.info('[pubsub] reportSubmitted', {
        submitterId,
        itemUrl,
        reportType,
        reportComment,
      })
      return Promise.resolve()
    },
  }
}

export enum EntityType {
  ITEM = 'PAGE',
  HIGHLIGHT = 'HIGHLIGHT',
  LABEL = 'LABEL',
  RSS_FEED = 'FEED',
}

export interface PubsubClient {
  userCreated: (
    userId: string,
    email: string,
    name: string,
    username: string
  ) => Promise<void>
  entityCreated: <T extends EntityEvent>(
    type: EntityType,
    data: T,
    userId: string
  ) => Promise<void>
  entityUpdated: <T extends EntityEvent>(
    type: EntityType,
    data: T,
    userId: string
  ) => Promise<void>
  entityDeleted: (type: EntityType, id: string, userId: string) => Promise<void>
  reportSubmitted(
    submitterId: string | undefined,
    itemUrl: string,
    reportType: ReportType[],
    reportComment: string
  ): Promise<void>
}

interface PubSubRequestMessage {
  data: string
  publishTime: string
}

export interface PubSubRequestBody {
  message: PubSubRequestMessage
}

const expired = (body: PubSubRequestBody): boolean => {
  const now = new Date()
  const expiredTime = new Date(body.message.publishTime)
  expiredTime.setHours(expiredTime.getHours() + 1)

  return now > expiredTime
}

// Retained for potential future webhook compatibility; GCP PubSub outbound publishing has been removed.
export const readPushSubscription = (
  req: express.Request
): { message: string | undefined; expired: boolean } => {
  if (req.query.token !== process.env.PUBSUB_VERIFICATION_TOKEN) {
    logger.info('query does not include valid pubsub token')
    return { message: undefined, expired: false }
  }

  // GCP PubSub sends the request as a base64 encoded string
  if (!('message' in req.body)) {
    logger.info('Invalid pubsub message: message not in body')
    return { message: undefined, expired: false }
  }

  const body = req.body as PubSubRequestBody
  const message = Buffer.from(body.message.data, 'base64').toString('utf-8')

  return { message: message, expired: expired(body) }
}
