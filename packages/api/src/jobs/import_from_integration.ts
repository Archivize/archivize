import axios from 'axios'
import { ImportItemState, Integration } from '../entity/integration'
import { env } from '../env'
import { ArticleSavingRequestStatus } from '../generated/graphql'
import { authTrx } from '../repository'
import { userRepository } from '../repository/user'
import { createPageSaveRequest } from '../services/create_page_save_request'
import { logger } from '../utils/logger'

export interface ImportFromIntegrationJobData {
  integrationId: string
  integrationName: string
  syncAt: number // unix timestamp in milliseconds
  state: ImportItemState
  userId: string
}

export const IMPORT_FROM_INTEGRATION_JOB_NAME = 'import-from-integration'

// limit the number of pages imported in a single sync, matching the
// original GCP integration-handler behavior
const MAX_ITEMS_TO_IMPORT = 20000

// State of a retrieved item as reported by the third-party integration.
enum RetrievedItemState {
  SUCCEEDED = 'SUCCEEDED',
  ARCHIVED = 'ARCHIVED',
  UNREAD = 'UNREAD',
  UNARCHIVED = 'UNARCHIVED',
  DELETED = 'DELETED',
  ALL = 'ALL',
}

interface RetrievedItem {
  url: string
  labels?: string[]
  state?: RetrievedItemState
}

interface RetrievedResult {
  data: RetrievedItem[]
  since?: number // unix timestamp in milliseconds
}

interface PocketResponse {
  status: number
  list: Record<string, PocketItem>
  since: number // unix timestamp in seconds
  error: string | null
}

interface PocketItem {
  given_url: string
  status: string // '0' normal, '1' archived, '2' deleted
  tags?: Record<string, { tag: string }>
}

// Map the persisted ImportItemState to the integration's retrieve state.
const toRetrievedState = (state: ImportItemState): RetrievedItemState => {
  switch (state) {
    case ImportItemState.Unread:
      return RetrievedItemState.UNREAD
    case ImportItemState.Archived:
      return RetrievedItemState.ARCHIVED
    case ImportItemState.All:
      return RetrievedItemState.ALL
    case ImportItemState.Unarchived:
    default:
      return RetrievedItemState.UNARCHIVED
  }
}

// Map the retrieved item state to the saving request status so archived
// items stay archived in the user's library.
const toSavingRequestStatus = (
  state?: RetrievedItemState
): ArticleSavingRequestStatus | undefined => {
  if (state === RetrievedItemState.ARCHIVED) {
    return ArticleSavingRequestStatus.Archived
  }
  return undefined
}

const retrievePocketData = async (
  token: string,
  since: number, // unix timestamp in milliseconds
  offset: number,
  state: RetrievedItemState,
  count = 100
): Promise<RetrievedResult> => {
  let pocketItemState = 'all'
  switch (state) {
    case RetrievedItemState.ARCHIVED:
      pocketItemState = 'archive'
      break
    case RetrievedItemState.UNREAD:
      pocketItemState = 'unread'
      break
  }

  const response = await axios.post<PocketResponse>(
    'https://getpocket.com/v3/get',
    {
      consumer_key: env.pocket.consumerKey,
      access_token: token,
      state: pocketItemState,
      detailType: 'complete',
      since: Math.floor(since / 1000), // Pocket expects seconds
      sort: 'oldest',
      count,
      offset,
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Accept': 'application/json',
      },
      timeout: 10000,
    }
  )

  const pocketData = response.data
  if (pocketData.error) {
    throw new Error(`Error retrieving pocket data: ${pocketData.error}`)
  }

  const statusToState: Record<string, RetrievedItemState> = {
    '0': RetrievedItemState.SUCCEEDED,
    '1': RetrievedItemState.ARCHIVED,
    '2': RetrievedItemState.DELETED,
  }
  const data = Object.values(pocketData.list || {}).map((item) => ({
    url: item.given_url,
    labels: item.tags
      ? Object.values(item.tags).map((tag) => tag.tag)
      : undefined,
    state: statusToState[item.status],
  }))

  return {
    data,
    since: pocketData.since * 1000,
  }
}

const retrieve = async (
  integrationName: string,
  token: string,
  since: number,
  offset: number,
  state: RetrievedItemState
): Promise<RetrievedResult> => {
  switch (integrationName.toLowerCase()) {
    case 'pocket':
      return retrievePocketData(token, since, offset, state)
    default:
      // Only Pocket supports importing pages. Other integrations (e.g.
      // Readwise) are export-only and have nothing to retrieve.
      throw new Error(
        `Integration does not support importing: ${integrationName}`
      )
  }
}

export const importFromIntegrationJob = async (
  data: ImportFromIntegrationJobData
): Promise<void> => {
  const { integrationId, integrationName, syncAt, state, userId } = data

  const integration = await authTrx(
    (t) =>
      t.getRepository(Integration).findOneBy({
        id: integrationId,
        user: { id: userId },
      }),
    { uid: userId }
  )
  if (!integration) {
    logger.error('import from integration: integration not found', {
      integrationId,
      userId,
    })
    return
  }

  const user = await userRepository.findById(userId)
  if (!user) {
    logger.error('import from integration: user not found', { userId })
    return
  }

  const stateToImport = toRetrievedState(state)
  let offset = 0
  let syncedAt = syncAt

  try {
    let retrievedData = await retrieve(
      integrationName,
      integration.token,
      syncAt,
      offset,
      stateToImport
    )
    syncedAt = retrievedData.since || Date.now()
    let items = retrievedData.data

    logger.info('import from integration: retrieved items', {
      userId,
      integrationId,
      total: offset,
      size: items.length,
    })

    while (items.length > 0 && offset < MAX_ITEMS_TO_IMPORT) {
      const toSave = items.filter((item) => {
        // skip deleted items
        if (item.state === RetrievedItemState.DELETED) {
          return false
        }
        // skip archived items when only importing unarchived
        return (
          stateToImport !== RetrievedItemState.UNARCHIVED ||
          item.state !== RetrievedItemState.ARCHIVED
        )
      })

      for (const item of toSave) {
        try {
          await createPageSaveRequest({
            user,
            url: item.url,
            state: toSavingRequestStatus(item.state),
            labels: item.labels?.map((name) => ({ name })),
          })
        } catch (error) {
          // a single bad URL should not abort the whole import
          logger.error('import from integration: failed to save url', {
            userId,
            integrationId,
            url: item.url,
            error,
          })
        }
      }

      offset += items.length

      retrievedData = await retrieve(
        integrationName,
        integration.token,
        syncAt,
        offset,
        stateToImport
      )
      syncedAt = retrievedData.since || Date.now()
      items = retrievedData.data

      logger.info('import from integration: retrieved items', {
        userId,
        integrationId,
        total: offset,
        size: items.length,
      })
    }
  } finally {
    // always update syncedAt (even when zero items were retrieved) so we
    // don't re-import from the same point forever, and clear the task name
    await authTrx(
      (t) =>
        t.getRepository(Integration).update(integrationId, {
          syncedAt: new Date(syncedAt),
          taskName: null,
        }),
      { uid: userId }
    )
  }

  logger.info('import from integration: done', {
    userId,
    integrationId,
    total: offset,
  })
}
