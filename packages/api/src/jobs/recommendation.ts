import { DeepPartial } from 'typeorm'
import { Recommendation } from '../entity/recommendation'
import { findLibraryItemById } from '../services/library_item'
import { addRecommendation } from '../services/recommendation'
import { logger } from '../utils/logger'

export interface RecommendationJobData {
  userId: string
  itemId: string
  recommendation: DeepPartial<Recommendation>
  highlightIds?: string[]
}

export const RECOMMENDATION_JOB_NAME = 'recommendation'

export const recommendationJob = async (data: RecommendationJobData) => {
  const { userId, itemId, recommendation, highlightIds } = data

  const item = await findLibraryItemById(itemId, userId, {
    relations: { highlights: true },
  })
  if (!item) {
    logger.error('recommendation job: library item not found', { itemId, userId })
    return
  }

  const result = await addRecommendation(
    item,
    recommendation as Recommendation,
    userId,
    highlightIds
  )
  if (!result) {
    logger.error('recommendation job: failed to add recommendation', {
      itemId,
      userId,
    })
  }
}
