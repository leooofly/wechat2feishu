// @ts-expect-error better-sqlite3 typings are not installed in this repo baseline.
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrations.js";
import { createTaskRepo } from "../src/services/task-repo.js";
import type { ArchiveTask } from "../src/types.js";

function buildReceivedTask(
  overrides: Partial<ArchiveTask> = {}
): ArchiveTask {
  return {
    id: "task-1",
    sourceUrl: "https://mp.weixin.qq.com/s/example",
    normalizedUrl: "https://mp.weixin.qq.com/s/example",
    status: "received",
    title: null,
    accountName: null,
    author: null,
    publishTime: null,
    feishuDocId: null,
    feishuDocUrl: null,
    errorCode: null,
    errorMessage: null,
    requestedBy: "ou_test_user",
    requestedAt: "2026-05-25T09:00:00.000Z",
    updatedAt: "2026-05-25T09:00:00.000Z",
    ...overrides
  };
}

describe("task repo", () => {
  it("creates and updates an archive task row", () => {
    const db = new Database(":memory:");
    runMigrations(db);
    const repo = createTaskRepo(db);

    repo.create(buildReceivedTask());
    repo.update({
      id: "task-1",
      status: "writing",
      title: "Migrated title",
      accountName: "Archive Account",
      updatedAt: "2026-05-25T10:00:00.000Z"
    });

    const row = db
      .prepare(
        `SELECT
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
        WHERE id = ?`
      )
      .get("task-1") as Record<string, unknown> | undefined;

    expect(row).toEqual({
      id: "task-1",
      source_url: "https://mp.weixin.qq.com/s/example",
      normalized_url: "https://mp.weixin.qq.com/s/example",
      status: "writing",
      title: "Migrated title",
      account_name: "Archive Account",
      author: null,
      publish_time: null,
      feishu_doc_id: null,
      feishu_doc_url: null,
      error_code: null,
      error_message: null,
      requested_by: "ou_test_user",
      requested_at: "2026-05-25T09:00:00.000Z",
      updated_at: "2026-05-25T10:00:00.000Z"
    });
  });

  it("returns the latest successful task for a normalized URL", () => {
    const db = new Database(":memory:");
    runMigrations(db);
    const repo = createTaskRepo(db);

    repo.create(
      buildReceivedTask({
        id: "task-older-success",
        status: "success",
        feishuDocId: "doc-1",
        feishuDocUrl: "https://feishu.cn/docx/doc-1",
        updatedAt: "2026-05-25T11:00:00.000Z"
      })
    );
    repo.create(
      buildReceivedTask({
        id: "task-failed",
        status: "failed_final",
        errorCode: "parse_failed",
        errorMessage: "no content",
        updatedAt: "2026-05-25T12:00:00.000Z"
      })
    );
    repo.create(
      buildReceivedTask({
        id: "task-latest-success",
        status: "success",
        title: "Latest Title",
        feishuDocId: "doc-2",
        feishuDocUrl: "https://feishu.cn/docx/doc-2",
        updatedAt: "2026-05-25T13:00:00.000Z"
      })
    );

    expect(
      repo.findSuccessfulByNormalizedUrl(
        "https://mp.weixin.qq.com/s/example"
      )
    ).toEqual(
      buildReceivedTask({
        id: "task-latest-success",
        status: "success",
        title: "Latest Title",
        feishuDocId: "doc-2",
        feishuDocUrl: "https://feishu.cn/docx/doc-2",
        updatedAt: "2026-05-25T13:00:00.000Z"
      })
    );
  });

  it("returns null when no successful task exists for a normalized URL", () => {
    const db = new Database(":memory:");
    runMigrations(db);
    const repo = createTaskRepo(db);

    repo.create(
      buildReceivedTask({
        id: "task-received"
      })
    );
    repo.create(
      buildReceivedTask({
        id: "task-failed",
        status: "failed_retryable",
        errorCode: "fetch_failed",
        errorMessage: "try again later"
      })
    );

    expect(
      repo.findSuccessfulByNormalizedUrl(
        "https://mp.weixin.qq.com/s/example"
      )
    ).toBeNull();
  });
});
