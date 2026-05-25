// @ts-expect-error better-sqlite3 typings are not installed in this repo baseline.
import type Database from "better-sqlite3";

const TASK_STATUS_CHECK = [
  "received",
  "fetching",
  "writing",
  "success",
  "failed_retryable",
  "failed_final"
]
  .map((status) => `'${status}'`)
  .join(", ");

export function runMigrations(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS archive_tasks (
      id TEXT PRIMARY KEY,
      source_url TEXT NOT NULL,
      normalized_url TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN (${TASK_STATUS_CHECK})),
      title TEXT,
      account_name TEXT,
      author TEXT,
      publish_time TEXT,
      feishu_doc_id TEXT,
      feishu_doc_url TEXT,
      error_code TEXT,
      error_message TEXT,
      requested_by TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS archive_tasks_normalized_status_updated_idx
      ON archive_tasks (normalized_url, status, updated_at DESC);
  `);
}
