import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
// @ts-expect-error better-sqlite3 typings are not installed in this repo baseline.
import Database from "better-sqlite3";
import type { ArchiveTask, TaskStatus } from "../types.js";
import { runMigrations } from "../db/migrations.js";

type ArchiveTaskUpdate = {
  id: string;
  sourceUrl?: string;
  normalizedUrl?: string;
  status?: TaskStatus;
  title?: string | null;
  accountName?: string | null;
  author?: string | null;
  publishTime?: string | null;
  feishuDocId?: string | null;
  feishuDocUrl?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  requestedBy?: string;
  requestedAt?: string;
  updatedAt?: string;
};

type ArchiveTaskRow = {
  id: string;
  source_url: string;
  normalized_url: string;
  status: TaskStatus;
  title: string | null;
  account_name: string | null;
  author: string | null;
  publish_time: string | null;
  feishu_doc_id: string | null;
  feishu_doc_url: string | null;
  error_code: string | null;
  error_message: string | null;
  requested_by: string;
  requested_at: string;
  updated_at: string;
};

export type TaskRepo = {
  create(task: ArchiveTask): void;
  update(task: ArchiveTaskUpdate): void;
  findSuccessfulByNormalizedUrl(normalizedUrl: string): ArchiveTask | null;
  close(): void;
};

function mapRowToArchiveTask(row: ArchiveTaskRow): ArchiveTask {
  return {
    id: row.id,
    sourceUrl: row.source_url,
    normalizedUrl: row.normalized_url,
    status: row.status,
    title: row.title,
    accountName: row.account_name,
    author: row.author,
    publishTime: row.publish_time,
    feishuDocId: row.feishu_doc_id,
    feishuDocUrl: row.feishu_doc_url,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at,
    updatedAt: row.updated_at
  };
}

export function createTaskRepo(databasePath: string): TaskRepo {
  mkdirSync(dirname(databasePath), { recursive: true });
  const db = new Database(databasePath);
  runMigrations(db);

  const insertTask = db.prepare(`
    INSERT INTO archive_tasks (
      id,
      source_url,
      normalized_url,
      status,
      title,
      account_name,
      author,
      publish_time,
      feishu_doc_id,
      feishu_doc_url,
      error_code,
      error_message,
      requested_by,
      requested_at,
      updated_at
    ) VALUES (
      @id,
      @sourceUrl,
      @normalizedUrl,
      @status,
      @title,
      @accountName,
      @author,
      @publishTime,
      @feishuDocId,
      @feishuDocUrl,
      @errorCode,
      @errorMessage,
      @requestedBy,
      @requestedAt,
      @updatedAt
    )
  `);

  const selectLatestSuccess = db.prepare(`
    SELECT
      id,
      source_url,
      normalized_url,
      status,
      title,
      account_name,
      author,
      publish_time,
      feishu_doc_id,
      feishu_doc_url,
      error_code,
      error_message,
      requested_by,
      requested_at,
      updated_at
    FROM archive_tasks
    WHERE normalized_url = ? AND status = 'success'
    ORDER BY updated_at DESC, rowid DESC
    LIMIT 1
  `);

  return {
    create(task: ArchiveTask): void {
      insertTask.run(task);
    },

    update(task: ArchiveTaskUpdate): void {
      const entries = Object.entries(task).filter(
        ([key, value]) => key !== "id" && value !== undefined
      );

      if (entries.length === 0) {
        return;
      }

      const assignments = entries.map(([key]) => {
        switch (key) {
          case "sourceUrl":
            return "source_url = @sourceUrl";
          case "normalizedUrl":
            return "normalized_url = @normalizedUrl";
          case "accountName":
            return "account_name = @accountName";
          case "publishTime":
            return "publish_time = @publishTime";
          case "feishuDocId":
            return "feishu_doc_id = @feishuDocId";
          case "feishuDocUrl":
            return "feishu_doc_url = @feishuDocUrl";
          case "errorCode":
            return "error_code = @errorCode";
          case "errorMessage":
            return "error_message = @errorMessage";
          case "requestedBy":
            return "requested_by = @requestedBy";
          case "requestedAt":
            return "requested_at = @requestedAt";
          case "updatedAt":
            return "updated_at = @updatedAt";
          default:
            return `${key} = @${key}`;
        }
      });

      db.prepare(`
        UPDATE archive_tasks
        SET ${assignments.join(", ")}
        WHERE id = @id
      `).run(task);
    },

    findSuccessfulByNormalizedUrl(normalizedUrl: string): ArchiveTask | null {
      const row = selectLatestSuccess.get(normalizedUrl) as
        | ArchiveTaskRow
        | undefined;

      return row ? mapRowToArchiveTask(row) : null;
    },

    close(): void {
      db.close();
    }
  };
}
