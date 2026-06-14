import { ImportItemState } from '../entity/integration'

export interface ImportFromIntegrationJobData {
  integrationId: string
  integrationName: string
  syncAt: number // unix timestamp in milliseconds
  state: ImportItemState
  userId: string
}

export const IMPORT_FROM_INTEGRATION_JOB_NAME = 'import-from-integration'

// NOTE: This job is a placeholder. The import-from-integration workflow
// requires the integration-handler microservice which is not yet wired into
// self-hosted deployments. The resolver that calls enqueueImportFromIntegration
// is currently commented out in resolvers/integrations/index.ts.
// TODO: implement inline import logic or restore the microservice path (#3)
export const importFromIntegrationJob = async (
  _data: ImportFromIntegrationJobData
): Promise<void> => {
  // no-op until implemented
  return
}
