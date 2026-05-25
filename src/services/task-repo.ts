import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
// @ts-expect-error better-sqlite3 typings are not installed in this repo baseline.
import Database from "better-sqlite3";
import type { ArchiveTask, TaskStatus } from "../types.js";
import { runMigrations } from "../db/migrations.js";

const TASK_STATUSES = [
  "received",
  "fetching",
  "writing",
  "success",
  "failed_retryable",
  "failed_final"
] as const satisfies readonly TaskStatus[];

type CreateArchiveTaskInput = {
  sourceUrl: string;
  normalizedUrl: string;
  requestedBy: string;
};

type ArchiveTaskUpdate = {
  id: string;
  status: TaskStatus;
  title?: string | null;
  accountName?: string | null;
  author?: string | null;
  publishTime?: string | null;
  feishuDocId?: string | null;
  feishuDocUrl?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
};

type ArchiveTaskRow = {
  id: string;
  source_url: string;
  normalized_url: string;
  status: string;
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
  create(task: CreateArchiveTaskInput): ArchiveTask;
  update(task: ArchiveTaskUpdate): void;
  findSuccessfulByNormalizedUrl(normalizedUrl: string): ArchiveTask | null;
  close(): void;
};

function assertTaskStatus(value: string): TaskStatus {
  if (TASK_STATUSES.includes(value as TaskStatus)) {
    return value as TaskStatus;
  }

  throw new Error(`Invalid task status in database: ${value}`);
}

function mapRowToArchiveTask(row: ArchiveTaskRow): ArchiveTask {
  return {
    id: row.id,
    sourceUrl: row.source_url,
    normalizedUrl: row.normalized_url,
    status: assertTaskStatus(row.status),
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

function nowIsoString(): string {
  return new Date().toISOString();
}

export function createTaskRepo(databasePath: string): TaskRepo {
  mkdirSync(dirname(databasePath), { recursive: true });
  const db = new Database(databasePath);
  try {
    runMigrations(db);
  } catch (error) {
    db.close();
    throw error;
  }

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
    create(task: CreateArchiveTaskInput): ArchiveTask {
      const timestamp = nowIsoString();
      const createdTask: ArchiveTask = {
        id: randomUUID(),
        sourceUrl: task.sourceUrl,
        normalizedUrl: task.normalizedUrl,
        status: "received",
        title: null,
        accountName: null,
        author: null,
        publishTime: null,
        feishuDocId: null,
        feishuDocUrl: null,
        errorCode: null,
        errorMessage: null,
        requestedBy: task.requestedBy,
        requestedAt: timestamp,
        updatedAt: timestamp
      };

      insertTask.run(createdTask);

      return createdTask;
    },

    update(task: ArchiveTaskUpdate): void {
      assertTaskStatus(task.status);
      const updatePayload = {
        ...task,
        updatedAt: nowIsoString()
      };
      const entries = Object.entries(updatePayload).filter(
        ([key, value]) => key !== "id" && value !== undefined
      );

      const assignments = entries.map(([key]) => {
        switch (key) {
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
          case "updatedAt":
            return "updated_at = @updatedAt";
          default:
            return `${key} = @${key}`;
        }
      });

      const result = db.prepare(`
        UPDATE archive_tasks
        SET ${assignments.join(", ")}
        WHERE id = @id
      `).run(updatePayload);

      if (result.changes === 0) {
        throw new Error(`Archive task not found for update: ${task.id}`);
      }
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
