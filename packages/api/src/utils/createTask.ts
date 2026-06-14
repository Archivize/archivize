/* eslint-disable prefer-const */
/* eslint-disable @typescript-eslint/restrict-template-expressions */
import { nanoid } from 'nanoid'
import { DeepPartial } from 'typeorm'
import { v4 as uuid } from 'uuid'
import { ImportItemState } from '../entity/integration'
import { Recommendation } from '../entity/recommendation'
import { FetchContentType } from '../entity/subscription'
import { env } from '../env'
import {
  ArticleSavingRequestStatus,
  CreateLabelInput,
  TaskState,
} from '../generated/graphql'
import { ImportFromIntegrationJobData, IMPORT_FROM_INTEGRATION_JOB_NAME } from '../jobs/import_from_integration'
import { AISummarizeJobData, AI_SUMMARIZE_JOB_NAME } from '../jobs/ai-summarize'
import {
  CreateDigestData,
  CreateDigestJobResponse,
  CreateDigestJobSchedule,
  CREATE_DIGEST_JOB,
  CRON_PATTERNS,
  getCronPattern,
} from '../jobs/ai/create_digest'
import { BulkActionData, BULK_ACTION_JOB_NAME } from '../jobs/bulk_action'
import { CallWebhookJobData, CALL_WEBHOOK_JOB_NAME } from '../jobs/call_webhook'
import { SendEmailJobData, SEND_EMAIL_JOB } from '../jobs/email/send_email'
import { EXPIRE_FOLDERS_JOB_NAME } from '../jobs/expire_folders'
import { EXPORT_JOB_NAME } from '../jobs/export'
import { THUMBNAIL_JOB } from '../jobs/find_thumbnail'
import { GENERATE_PREVIEW_CONTENT_JOB } from '../jobs/generate_preview_content'
import { EXPORT_ALL_ITEMS_JOB_NAME } from '../jobs/integration/export_all_items'
import {
  ExportItemJobData,
  EXPORT_ITEM_JOB_NAME,
} from '../jobs/integration/export_item'
import {
  ProcessYouTubeTranscriptJobData,
  ProcessYouTubeVideoJobData,
  PROCESS_YOUTUBE_TRANSCRIPT_JOB_NAME,
  PROCESS_YOUTUBE_VIDEO_JOB_NAME,
} from '../jobs/process-youtube-video'
import { PRUNE_TRASH_JOB } from '../jobs/prune_trash'
import {
  queueRSSRefreshFeedJob,
  REFRESH_ALL_FEEDS_JOB_NAME,
  REFRESH_FEED_JOB_NAME,
} from '../jobs/rss/refreshAllFeeds'
import {
  ScoreLibraryItemJobData,
  SCORE_LIBRARY_ITEM_JOB,
} from '../jobs/score_library_item'
import { SYNC_READ_POSITIONS_JOB_NAME } from '../jobs/sync_read_positions'
import { TriggerRuleJobData, TRIGGER_RULE_JOB_NAME } from '../jobs/trigger_rule'
import {
  UpdateHighlightData,
  UpdateLabelsData,
  UPDATE_HIGHLIGHT_JOB,
  UPDATE_LABELS_JOB,
} from '../jobs/update_db'
import { UpdateHomeJobData, UPDATE_HOME_JOB } from '../jobs/update_home'
import {
  UploadContentJobData,
  UPLOAD_CONTENT_JOB,
} from '../jobs/upload_content'
import {
  RecommendationJobData,
  RECOMMENDATION_JOB_NAME,
} from '../jobs/recommendation'
import {
  TextToSpeechJobData,
  TEXT_TO_SPEECH_JOB_NAME,
} from '../jobs/text_to_speech'
import { CONTENT_FETCH_QUEUE, getQueue, JOB_VERSION } from '../queue-processor'
import { redisDataSource } from '../redis_data_source'
import { writeDigest } from '../services/digest'
import { stringToHash } from './helpers'
import { logger } from './logger'
import { EXPORT_QUEUE_NAME } from '../export-processor'

const FETCH_CONTENT_JOB = 'fetch-content'

/**
 * we want to prioritized jobs by the expected time to complete
 * lower number means higher priority
 * priority 1: jobs that are expected to run immediately
 * priority 5: jobs that are expected to run in less than 10 seconds
 * priority 10: jobs that are expected to run in less than 1 minute
 * priority 50: jobs that are expected to run in less than 30 minutes
 * priority 100: jobs that are expected to run in less than 1 hour
 **/
export const getJobPriority = (jobName: string): number => {
  switch (jobName) {
    case UPDATE_LABELS_JOB:
    case UPDATE_HIGHLIGHT_JOB:
    case SYNC_READ_POSITIONS_JOB_NAME:
    case SEND_EMAIL_JOB:
    case UPDATE_HOME_JOB:
    case `${FETCH_CONTENT_JOB}_high`:
      return 1
    case AI_SUMMARIZE_JOB_NAME:
    case PROCESS_YOUTUBE_VIDEO_JOB_NAME:
    case `${FETCH_CONTENT_JOB}_low`:
    case `${FETCH_CONTENT_JOB}_rss_high`:
      return 5
    case BULK_ACTION_JOB_NAME:
    case `${REFRESH_FEED_JOB_NAME}_high`:
    case PROCESS_YOUTUBE_TRANSCRIPT_JOB_NAME:
    case UPLOAD_CONTENT_JOB:
    case SCORE_LIBRARY_ITEM_JOB:
    case `${FETCH_CONTENT_JOB}_rss_low`:
    case TRIGGER_RULE_JOB_NAME:
    case THUMBNAIL_JOB:
    case RECOMMENDATION_JOB_NAME:
    case IMPORT_FROM_INTEGRATION_JOB_NAME:
    case TEXT_TO_SPEECH_JOB_NAME:
      return 10
    case `${REFRESH_FEED_JOB_NAME}_low`:
    case CREATE_DIGEST_JOB:
      return 50
    case REFRESH_ALL_FEEDS_JOB_NAME:
    case GENERATE_PREVIEW_CONTENT_JOB:
    case PRUNE_TRASH_JOB:
    case EXPIRE_FOLDERS_JOB_NAME:
    case EXPORT_JOB_NAME:
      return 100

    default:
      logger.error(`unknown job name: ${jobName}`)
      return 1
  }
}

// ---------------------------------------------------------------------------
// GCP Cloud Tasks functions removed — all job dispatch now goes through BullMQ.
// See: https://github.com/Archivize/archivize/issues/1
// ---------------------------------------------------------------------------

export const enqueueReminder = async (
  _userId: string,
  _scheduleTime: number
): Promise<string> => {
  // Reminders are not yet implemented in self-hosted mode.
  // Returning a placeholder id so callers do not break.
  return nanoid()
}

// ---------------------------------------------------------------------------
// All GCP Cloud Tasks functions have been removed.
// Job dispatch now goes exclusively through BullMQ over Redis.
// ---------------------------------------------------------------------------


/**
 * Cancel a BullMQ job by its ID.
 * Replaces the old GCP Cloud Tasks `deleteTask` call.
 */
export const deleteTask = async (
  jobId: string
): Promise<void> => {
  const queue = await getQueue()
  if (!queue) return

  const job = await queue.getJob(jobId)
  if (job) {
    await job.remove()
    logger.info(`[queue] removed job ${jobId}`)
  }
}

export interface FetchContentJobData {
  url: string
  users: Array<{
    id: string
    folder?: string
    libraryItemId: string
  }>
  priority: 'low' | 'high'
  state?: ArticleSavingRequestStatus
  labels?: Array<CreateLabelInput>
  locale?: string
  timezone?: string
  savedAt?: string
  publishedAt?: string
  folder?: string
  rssFeedUrl?: string
  source?: string
}

/**
 * Enqueues the task for the article content parsing with Puppeteer by URL
 * @param url - URL address of the article to parse
 * @param userId - Id of the user authorized
 * @param saveRequestId - Id of the article_saving_request table record
 * @param priority - Priority of the task
 * @param queue - Queue name
 * @returns Name of the task created
 */
export const enqueueFetchContentJob = async (
  data: FetchContentJobData
): Promise<string> => {
  const queue = await getQueue(CONTENT_FETCH_QUEUE)
  if (!queue) {
    throw new Error('No queue found')
  }

  const jobName = `${FETCH_CONTENT_JOB}${data.rssFeedUrl ? '_rss' : ''}_${
    data.priority
  }`

  // sort the data to make sure the hash is consistent
  const sortedData = JSON.stringify(data, Object.keys(data).sort())
  const jobId = `${FETCH_CONTENT_JOB}_${stringToHash(
    sortedData
  )}_${JOB_VERSION}`
  const priority = getJobPriority(jobName)

  const job = await queue.add(FETCH_CONTENT_JOB, data, {
    jobId,
    removeOnComplete: true,
    removeOnFail: true,
    priority,
    attempts: 2,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
  })

  if (!job || !job.id) {
    logger.error('Error while enqueuing fetch-content job', data)
    throw new Error('Error while enqueuing fetch-content job')
  }

  return job.id
}

export const enqueueTextToSpeech = async ({
  userId,
  speechId,
  text,
  voice,
  textType,
  language,
  rate,
  isUltraRealisticVoice,
  bucket,
}: {
  userId: string
  speechId: string
  text: string
  voice: string
  priority: 'low' | 'high'
  bucket?: string
  textType?: 'text' | 'ssml'
  queue?: string
  location?: string
  isUltraRealisticVoice?: boolean
  language?: string
  rate?: string
  featureName?: string
  grantedAt?: Date | null
}): Promise<string> => {
  const queue = await getQueue()
  if (!queue) {
    throw new Error('No queue found')
  }

  const data: TextToSpeechJobData = {
    userId,
    speechId,
    text,
    voice,
    textType,
    language,
    rate,
    isUltraRealisticVoice,
    bucket,
  }

  const job = await queue.add(TEXT_TO_SPEECH_JOB_NAME, data, {
    priority: getJobPriority(TEXT_TO_SPEECH_JOB_NAME),
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
  })

  return job.id ?? ''
}

/**
 * Enqueue a recommendation job via BullMQ.
 * The authToken parameter is retained for API compatibility but is no longer
 * needed — the job handler calls the service layer directly.
 */
export const enqueueRecommendation = async (
  userId: string,
  itemId: string,
  recommendation: DeepPartial<Recommendation>,
  _authToken: string,
  highlightIds?: string[]
): Promise<string> => {
  const queue = await getQueue()
  if (!queue) {
    throw new Error('No queue found')
  }

  const data: RecommendationJobData = {
    userId,
    itemId,
    recommendation,
    highlightIds,
  }

  const job = await queue.add(RECOMMENDATION_JOB_NAME, data, {
    priority: getJobPriority(RECOMMENDATION_JOB_NAME),
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
  })

  if (!job || !job.id) {
    throw new Error('Error while enqueuing recommendation job')
  }

  return job.id
}

/**
 * Enqueue an integration import job via BullMQ.
 * The authToken parameter is retained for API compatibility but is no longer
 * needed — the job fetches the integration token from the database directly.
 */
export const enqueueImportFromIntegration = async (
  integrationId: string,
  integrationName: string,
  syncAt: number,
  _authToken: string,
  state: ImportItemState,
  userId: string
): Promise<string> => {
  const queue = await getQueue()
  if (!queue) {
    throw new Error('No queue found')
  }

  const data: ImportFromIntegrationJobData = {
    integrationId,
    integrationName,
    syncAt,
    state,
    userId,
  }

  const job = await queue.add(IMPORT_FROM_INTEGRATION_JOB_NAME, data, {
    priority: getJobPriority(IMPORT_FROM_INTEGRATION_JOB_NAME),
    attempts: 2,
    backoff: { type: 'exponential', delay: 5000 },
  })

  if (!job || !job.id) {
    throw new Error('Error while enqueuing import-from-integration job')
  }

  return job.id
}

export const enqueueExportToIntegration = async (
  integrationId: string,
  userId: string
) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }
  const payload = {
    userId,
    integrationId,
  }
  return queue.add(EXPORT_ALL_ITEMS_JOB_NAME, payload, {
    priority: getJobPriority(EXPORT_ALL_ITEMS_JOB_NAME),
    attempts: 1,
  })
}

export const enqueueThumbnailJob = async (
  userId: string,
  libraryItemId: string
) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }
  const payload = {
    userId,
    libraryItemId,
  }
  return queue.add(THUMBNAIL_JOB, payload, {
    priority: getJobPriority(THUMBNAIL_JOB),
    attempts: 1,
    delay: 1000,
  })
}

export interface RssSubscriptionGroup {
  url: string
  subscriptionIds: string[]
  userIds: string[]
  mostRecentItemDates: (Date | null)[]
  scheduledDates: Date[]
  checksums: (string | null)[]
  fetchContentTypes: FetchContentType[]
  folders: string[]
}

export const enqueueRssFeedFetch = async (
  subscriptionGroup: RssSubscriptionGroup
): Promise<string> => {
  const payload = {
    refreshContext: {
      type: 'user-added',
      refreshID: uuid(),
      startedAt: new Date().toISOString(),
    },
    subscriptionIds: subscriptionGroup.subscriptionIds,
    feedUrl: subscriptionGroup.url,
    mostRecentItemDates: subscriptionGroup.mostRecentItemDates.map(
      (timestamp) => timestamp?.getTime() || 0
    ), // unix timestamp in milliseconds
    lastFetchedChecksums: subscriptionGroup.checksums,
    scheduledTimestamps: subscriptionGroup.scheduledDates.map((timestamp) =>
      timestamp.getTime()
    ), // unix timestamp in milliseconds
    userIds: subscriptionGroup.userIds,
    fetchContentTypes: subscriptionGroup.fetchContentTypes,
    folders: subscriptionGroup.folders,
  }

  let jobid = `refresh-feed_${stringToHash(
    subscriptionGroup.url
  )}_${stringToHash(JSON.stringify(subscriptionGroup.userIds.sort()))}`

  if (redisDataSource.workerRedisClient) {
    let job = await queueRSSRefreshFeedJob(jobid, payload, {
      priority: 'high',
    })
    if (!job || !job.id) {
      throw 'unable to queue rss-refresh-feed-job, job did not enqueue'
    }
    return job.id
  } else {
    throw 'unable to queue rss-refresh-feed-job, redis is not configured'
  }
}

export const enqueueTriggerRuleJob = async (data: TriggerRuleJobData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(TRIGGER_RULE_JOB_NAME, data, {
    priority: getJobPriority(TRIGGER_RULE_JOB_NAME),
    attempts: 1,
    delay: 500,
  })
}

export const enqueueWebhookJob = async (data: CallWebhookJobData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(CALL_WEBHOOK_JOB_NAME, data, {
    priority: getJobPriority(CALL_WEBHOOK_JOB_NAME),
    attempts: 1,
  })
}

export const enqueueAISummarizeJob = async (data: AISummarizeJobData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(AI_SUMMARIZE_JOB_NAME, data, {
    priority: getJobPriority(AI_SUMMARIZE_JOB_NAME),
    attempts: 3,
  })
}

export const enqueueProcessYouTubeVideo = async (
  data: ProcessYouTubeVideoJobData
) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(PROCESS_YOUTUBE_VIDEO_JOB_NAME, data, {
    priority: getJobPriority(PROCESS_YOUTUBE_VIDEO_JOB_NAME),
    attempts: 3,
    delay: 2000,
  })
}

export const enqueueProcessYouTubeTranscript = async (
  data: ProcessYouTubeTranscriptJobData
) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(PROCESS_YOUTUBE_TRANSCRIPT_JOB_NAME, data, {
    priority: getJobPriority(PROCESS_YOUTUBE_TRANSCRIPT_JOB_NAME),
    attempts: 3,
    delay: 2000,
  })
}

export const bulkEnqueueUpdateLabels = async (data: UpdateLabelsData[]) => {
  const queue = await getQueue()
  if (!queue) {
    return []
  }

  const jobs = data.map((d) => ({
    name: UPDATE_LABELS_JOB,
    data: d,
    opts: {
      jobId: `${UPDATE_LABELS_JOB}_${d.libraryItemId}_${JOB_VERSION}`,
      attempts: 6,
      priority: getJobPriority(UPDATE_LABELS_JOB),
      removeOnComplete: true,
      removeOnFail: true,
    },
  }))

  try {
    return queue.addBulk(jobs)
  } catch (error) {
    logger.error('error enqueuing update labels jobs', error)
    return []
  }
}

export const enqueueUpdateHighlight = async (data: UpdateHighlightData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  try {
    return queue.add(UPDATE_HIGHLIGHT_JOB, data, {
      jobId: `${UPDATE_HIGHLIGHT_JOB}_${data.libraryItemId}_${JOB_VERSION}`,
      attempts: 6,
      priority: getJobPriority(UPDATE_HIGHLIGHT_JOB),
      removeOnComplete: true,
      removeOnFail: true,
    })
  } catch (error) {
    logger.error('error enqueuing update highlight job', error)
  }
}

export const enqueueBulkAction = async (data: BulkActionData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  const jobId = `${BULK_ACTION_JOB_NAME}_${data.userId}_${JOB_VERSION}`

  try {
    return queue.add(BULK_ACTION_JOB_NAME, data, {
      attempts: 1,
      priority: getJobPriority(BULK_ACTION_JOB_NAME),
      jobId, // deduplication
      removeOnComplete: true,
      removeOnFail: true,
    })
  } catch (error) {
    logger.error('error enqueuing bulk action job', error)
  }
}

export const enqueueExportItem = async (jobData: ExportItemJobData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(EXPORT_ITEM_JOB_NAME, jobData, {
    attempts: 3,
    priority: getJobPriority(EXPORT_ITEM_JOB_NAME),
    backoff: {
      type: 'exponential',
      delay: 10000, // 10 seconds
    },
  })
}

export const enqueueSendEmail = async (jobData: SendEmailJobData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(SEND_EMAIL_JOB, jobData, {
    attempts: 1, // only try once
    priority: getJobPriority(SEND_EMAIL_JOB),
  })
}

export const scheduledDigestJobOptions = (
  schedule: CreateDigestJobSchedule
) => ({
  pattern: getCronPattern(schedule),
  tz: 'UTC',
})

export const removeDigestJobs = async (userId: string) => {
  const queue = await getQueue()
  if (!queue) {
    throw new Error('No queue found')
  }

  const jobId = `${CREATE_DIGEST_JOB}_${userId}`

  // remove existing one-time job if any
  const job = await queue.getJob(jobId)
  if (job) {
    await job.remove()
    logger.info('existing job removed', { jobId })
  }

  // remove existing repeated job if any
  await Promise.all(
    Object.keys(CRON_PATTERNS).map((key) =>
      queue.removeRepeatable(
        CREATE_DIGEST_JOB,
        scheduledDigestJobOptions(key as CreateDigestJobSchedule),
        jobId
      )
    )
  )
}

export const enqueueCreateDigest = async (
  data: CreateDigestData,
  schedule?: CreateDigestJobSchedule
): Promise<CreateDigestJobResponse> => {
  const queue = await getQueue()
  if (!queue) {
    throw new Error('No queue found')
  }

  // generate unique id for the digest
  data.id = uuid()
  // enqueue create digest job immediately
  const jobId = `${CREATE_DIGEST_JOB}_${data.userId}`
  const job = await queue.add(CREATE_DIGEST_JOB, data, {
    jobId, // dedupe by job id
    removeOnComplete: true,
    removeOnFail: true,
    attempts: 1,
    priority: getJobPriority(CREATE_DIGEST_JOB),
  })

  if (!job || !job.id) {
    logger.error('Error while enqueuing create digest job', data)
    throw new Error('Error while enqueuing create digest job')
  }

  logger.info('create digest job enqueued', { jobId })

  const digest = {
    id: data.id,
    jobState: TaskState.Running,
  }

  // update digest job state in redis
  await writeDigest(data.userId, digest)

  if (schedule) {
    // schedule repeated job
    // delete the digest id to avoid duplication
    delete data.id

    const job = await queue.add(CREATE_DIGEST_JOB, data, {
      attempts: 1,
      priority: getJobPriority(CREATE_DIGEST_JOB),
      repeat: {
        ...scheduledDigestJobOptions(schedule), // cron parser options (tz, etc.)
        jobId,
      },
    })

    if (!job || !job.id) {
      logger.error('Error while scheduling create digest job', data)
      throw new Error('Error while scheduling create digest job')
    }

    logger.info('create digest job scheduled', { jobId, schedule })
  }

  return {
    jobId: digest.id,
    jobState: digest.jobState,
  }
}

export const enqueueBulkUploadContentJob = async (
  data: UploadContentJobData[]
) => {
  const queue = await getQueue()
  if (!queue) {
    return ''
  }

  const jobs = data.map((d) => ({
    name: UPLOAD_CONTENT_JOB,
    data: d,
    opts: {
      jobId: `${UPLOAD_CONTENT_JOB}_${d.filePath}_${JOB_VERSION}`, // dedupe by job id
      removeOnComplete: true,
      removeOnFail: true,
      attempts: 3,
      priority: getJobPriority(UPLOAD_CONTENT_JOB),
    },
  }))

  return queue.addBulk(jobs)
}

export const updateHomeJobId = (userId: string) =>
  `${UPDATE_HOME_JOB}_${userId}_${JOB_VERSION}`

export const enqueueUpdateHomeJob = async (data: UpdateHomeJobData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(UPDATE_HOME_JOB, data, {
    jobId: updateHomeJobId(data.userId),
    removeOnComplete: true,
    removeOnFail: true,
    priority: getJobPriority(UPDATE_HOME_JOB),
    attempts: 3,
  })
}

export const updateScoreJobId = (userId: string) =>
  `${SCORE_LIBRARY_ITEM_JOB}_${userId}_${JOB_VERSION}`

export const enqueueScoreJob = async (data: ScoreLibraryItemJobData) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(SCORE_LIBRARY_ITEM_JOB, data, {
    jobId: updateScoreJobId(data.userId),
    removeOnComplete: true,
    removeOnFail: true,
    priority: getJobPriority(SCORE_LIBRARY_ITEM_JOB),
    attempts: 3,
  })
}

export const enqueueGeneratePreviewContentJob = async (
  libraryItemId: string,
  userId: string
) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(
    GENERATE_PREVIEW_CONTENT_JOB,
    {
      libraryItemId,
      userId,
    },
    {
      jobId: `${GENERATE_PREVIEW_CONTENT_JOB}_${libraryItemId}_${JOB_VERSION}`,
      removeOnComplete: true,
      removeOnFail: true,
      priority: getJobPriority(GENERATE_PREVIEW_CONTENT_JOB),
      attempts: 3,
    }
  )
}

export const enqueuePruneTrashJob = async (numDays: number) => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(
    PRUNE_TRASH_JOB,
    { numDays },
    {
      jobId: `${PRUNE_TRASH_JOB}_${numDays}_${JOB_VERSION}`,
      removeOnComplete: true,
      removeOnFail: true,
      priority: getJobPriority(PRUNE_TRASH_JOB),
      attempts: 3,
    }
  )
}

export const enqueueExpireFoldersJob = async () => {
  const queue = await getQueue()
  if (!queue) {
    return undefined
  }

  return queue.add(
    EXPIRE_FOLDERS_JOB_NAME,
    {},
    {
      jobId: `${EXPIRE_FOLDERS_JOB_NAME}_${JOB_VERSION}`,
      removeOnComplete: true,
      removeOnFail: true,
      priority: getJobPriority(EXPIRE_FOLDERS_JOB_NAME),
      attempts: 3,
    }
  )
}

export const queueExportJob = async (userId: string, exportId: string) => {
  const queue = await getQueue(EXPORT_QUEUE_NAME)
  if (!queue) {
    return undefined
  }

  return queue.add(
    EXPORT_JOB_NAME,
    { userId, exportId },
    {
      jobId: `${EXPORT_JOB_NAME}_${userId}_${JOB_VERSION}`,
      removeOnComplete: true,
      removeOnFail: true,
      priority: getJobPriority(EXPORT_JOB_NAME),
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 60_000,
      },
    }
  )
}


