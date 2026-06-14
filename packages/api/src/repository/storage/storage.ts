import { env } from '../../env'
import { S3StorageClient } from './S3StorageClient'
import { GcsStorageClient } from './GcsStorageClient'

// Use GCS only when explicitly configured with a service account key file.
// Default to S3-compatible storage (Minio for self-hosted, or any S3 endpoint).
export const storage = env.fileUpload.gcsUploadSAKeyFilePath
  ? new GcsStorageClient(env.fileUpload.gcsUploadSAKeyFilePath)
  : new S3StorageClient(
      env.fileUpload.localMinioUrl,
      env.fileUpload.internalMinioUrl
    )
