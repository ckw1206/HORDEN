/** `services/cloud` public barrel (`17-backend-and-services.md` §8). */

export type {
  BoardQuery,
  BoardRow,
  CloudClient,
  LeaderboardClient,
  LeaderboardProfile,
  MySubmission,
  ProfileResult,
  SubmissionStatus,
  SubmitResult,
  CloudSession,
  CloudStore,
  PutResult,
  RecordRef,
  RemoteRow,
} from "./backend";
export {
  CloudSync,
  parseEnvelopeText,
  type CloudSaveStore,
  type CloudSyncOptions,
  type ConflictChoice,
  type ConflictInfo,
  type ParsedEnvelope,
  type ReconcileReport,
  type SyncStatus,
} from "./sync";
export {
  MemorySyncState,
  StoredSyncState,
  type KeyValueStorage,
  type SyncBase,
  type SyncStateStore,
} from "./sync-state";
export { createSupabaseClient, readCloudConfig, type CloudConfig } from "./supabase-backend";
