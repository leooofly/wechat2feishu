import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
// @ts-expect-error better-sqlite3 typings are not installed in this repo baseline.
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTaskRepo } from "../src/services/task-repo.js";
import type { ArchiveTask } from "../src/types.js";

function createTempDatabasePath(): { tempRoot: string; databasePath: string } {
  const tempRoot = mkdtempSync(join(tmpdir(), "wechat2feishu-task-repo-"));

  return {
    tempRoot,
    databasePath: join(tempRoot, "nested", "archive", "tasks.db")
  };
}

function readTaskRow(
  databasePath: string,
  id: string
): Record<string, unknown> | undefined {
  const db = new Database(databasePath, { readonly: true });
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
    .get(id) as Record<string, unknown> | undefined;

  db.close();

  return row;
}

function expectStoredTask(
  task: ArchiveTask,
  expected: Partial<ArchiveTask> = {}
): void {
  expect(task).toEqual({
    id: expect.any(String),
    sourceUrl: "https://mp.weixin.qq.com/s/example?foo=1",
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
    ...expected
  });
}

describe("task repo", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("bootstraps the database from a path, creates parent directories, and inserts a received task", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T09:00:00.000Z"));
    const { tempRoot, databasePath } = createTempDatabasePath();
    const repo = createTaskRepo(databasePath);

    const created = repo.create({
      sourceUrl: "https://mp.weixin.qq.com/s/example?foo=1",
      normalizedUrl: "https://mp.weixin.qq.com/s/example",
      requestedBy: "ou_test_user"
    });

    expectStoredTask(created);
    expect(readTaskRow(databasePath, created.id)).toEqual({
      id: created.id,
      source_url: "https://mp.weixin.qq.com/s/example?foo=1",
      normalized_url: "https://mp.weixin.qq.com/s/example",
      status: "received",
      title: null,
      account_name: null,
      author: null,
      publish_time: null,
      feishu_doc_id: null,
      feishu_doc_url: null,
      error_code: null,
      error_message: null,
      requested_by: "ou_test_user",
      requested_at: "2026-05-25T09:00:00.000Z",
      updated_at: "2026-05-25T09:00:00.000Z"
    });

    repo.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("updates task progression fields and manages updatedAt internally", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T09:00:00.000Z"));
    const { tempRoot, databasePath } = createTempDatabasePath();
    const repo = createTaskRepo(databasePath);
    const created = repo.create({
      sourceUrl: "https://mp.weixin.qq.com/s/example?foo=1",
      normalizedUrl: "https://mp.weixin.qq.com/s/example",
      requestedBy: "ou_test_user"
    });

    vi.setSystemTime(new Date("2026-05-25T10:00:00.000Z"));
    repo.update({
      id: created.id,
      status: "writing",
      title: "Migrated title",
      accountName: "Archive Account"
    });

    expect(readTaskRow(databasePath, created.id)).toEqual({
      id: created.id,
      source_url: "https://mp.weixin.qq.com/s/example?foo=1",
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

    repo.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("returns the latest successful task for a normalized URL", () => {
    vi.useFakeTimers();
    const { tempRoot, databasePath } = createTempDatabasePath();
    const repo = createTaskRepo(databasePath);

    vi.setSystemTime(new Date("2026-05-25T11:00:00.000Z"));
    const olderSuccess = repo.create({
      sourceUrl: "https://mp.weixin.qq.com/s/example?utm=older",
      normalizedUrl: "https://mp.weixin.qq.com/s/example",
      requestedBy: "ou_test_user"
    });
    repo.update({
      id: olderSuccess.id,
      status: "success",
      feishuDocId: "doc-1",
      feishuDocUrl: "https://feishu.cn/docx/doc-1"
    });

    vi.setSystemTime(new Date("2026-05-25T12:00:00.000Z"));
    const failedTask = repo.create({
      sourceUrl: "https://mp.weixin.qq.com/s/example?utm=failed",
      normalizedUrl: "https://mp.weixin.qq.com/s/example",
      requestedBy: "ou_test_user"
    });
    repo.update({
      id: failedTask.id,
      status: "failed_final",
      errorCode: "parse_failed",
      errorMessage: "no content"
    });

    vi.setSystemTime(new Date("2026-05-25T13:00:00.000Z"));
    const latestSuccess = repo.create({
      sourceUrl: "https://mp.weixin.qq.com/s/example?utm=latest",
      normalizedUrl: "https://mp.weixin.qq.com/s/example",
      requestedBy: "ou_test_user"
    });
    repo.update({
      id: latestSuccess.id,
      status: "success",
      title: "Latest Title",
      feishuDocId: "doc-2",
      feishuDocUrl: "https://feishu.cn/docx/doc-2"
    });

    expect(
      repo.findSuccessfulByNormalizedUrl(
        "https://mp.weixin.qq.com/s/example"
      )
    ).toEqual({
      ...latestSuccess,
      status: "success",
      title: "Latest Title",
      feishuDocId: "doc-2",
      feishuDocUrl: "https://feishu.cn/docx/doc-2",
      updatedAt: "2026-05-25T13:00:00.000Z"
    });

    repo.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("returns null when no successful task exists for a normalized URL", () => {
    vi.useFakeTimers();
    const { tempRoot, databasePath } = createTempDatabasePath();
    const repo = createTaskRepo(databasePath);

    vi.setSystemTime(new Date("2026-05-25T09:00:00.000Z"));
    repo.create({
      sourceUrl: "https://mp.weixin.qq.com/s/example?utm=received",
      normalizedUrl: "https://mp.weixin.qq.com/s/example",
      requestedBy: "ou_test_user"
    });

    vi.setSystemTime(new Date("2026-05-25T10:00:00.000Z"));
    const failedTask = repo.create({
      sourceUrl: "https://mp.weixin.qq.com/s/example?utm=failed",
      normalizedUrl: "https://mp.weixin.qq.com/s/example",
      requestedBy: "ou_test_user"
    });
    repo.update({
      id: failedTask.id,
      status: "failed_retryable",
      errorCode: "fetch_failed",
      errorMessage: "try again later"
    });

    expect(
      repo.findSuccessfulByNormalizedUrl(
        "https://mp.weixin.qq.com/s/example"
      )
    ).toBeNull();

    repo.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });
});
