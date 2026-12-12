/**
 * `services/cloud/backend.ts` — the narrow interface the sync engine talks to
 * (`17-backend-and-services.md` §8). The engine knows nothing about Supabase or
 * Google; `supabase-backend.ts` is the one adapter and tests use a fake.
 */

/** The three stores that sync, as in `saves.store`. */
export type CloudStore = "profile" | "settings" | "characters";

/** One record: `key` is `""` for profile and settings, the character id for characters. */
export interface RecordRef {
  readonly store: CloudStore;
  readonly key: string;
}

/** A row as the server holds it. `envelope` is the save envelope's JSON text. */
export interface RemoteRow extends RecordRef {
  readonly envelope: string;
  readonly rev: number;
  readonly deviceId: string;
  readonly updatedAt: number;
}

export type PutResult =
  | { readonly status: "ok"; readonly rev: number }
  /** `row` is the current server row, or `null` when the server holds none. */
  | { readonly status: "conflict"; readonly row: RemoteRow | null }
  | { readonly status: "rejected"; readonly reason: string };

export interface CloudSession {
  readonly userId: string;
}

export interface CloudClient {
  /** The signed-in session, or `null`. Never throws. */
  getSession(): Promise<CloudSession | null>;
  /** Starts the Google OAuth redirect. The page navigates away; the promise may never settle. */
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
  onSessionChange(listener: (session: CloudSession | null) => void): () => void;
  /** Every record the caller owns. Throws when offline. */
  getAll(): Promise<RemoteRow[]>;
  /** Compare-and-set write: succeeds only when the server revision equals `baseRev` (0 = no row). */
  put(ref: RecordRef, envelope: string, baseRev: number, deviceId: string): Promise<PutResult>;
  /** "Delete my cloud data": removes the caller's rows and auth user, then signs out. */
  deleteAllData(): Promise<void>;
}

export function refId(ref: RecordRef): string {
  return `${ref.store}:${ref.key}`;
}
