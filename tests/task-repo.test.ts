import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
// @ts-expect-error better-sqlite3 typings are not installed in this repo baseline.
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTaskRepo, type TaskRepo } from "../src/services/task-repo.js";
import type { ArchiveTask } from "../src/types.js";

function createTempDatabasePath(): { tempRoot: string; databasePath: string } {
  const tempRoot = mkdtempSync(join(tmpdir(), "wechat2feishu-task-repo-"));

  return {
    tempRoot,
    databasePath: join(tempRoot, "nested", "archive", "tasks.db")
  };
}

const cleanupTasks: Array<() => void> = [];

function registerCleanupTask(cleanup: () => void): void {
  cleanupTasks.unshift(cleanup);
}

function createManagedTaskRepo(): {
  tempRoot: string;
  databasePath: string;
  repo: TaskRepo;
} {
  const { tempRoot, databasePath } = createTempDatabasePath();
  const repo = createTaskRepo(databasePath);

  registerCleanupTask(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });
  registerCleanupTask(() => {
    repo.close();
  });

  return { tempRoot, databasePath, repo };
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
    try {
      for (const cleanupTask of cleanupTasks) {
        try {
          cleanupTask();
        } catch {
          // Cleanup should not mask the test failure that triggered it.
        }
      }
    } finally {
      cleanupTasks.length = 0;
      vi.useRealTimers();
    }
  });

  it("bootstraps the database from a path, creates parent directories, and inserts a received task", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T09:00:00.000Z"));
    const { databasePath, repo } = createManagedTaskRepo();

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

  });

  it("updates task progression fields and manages updatedAt internally", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T09:00:00.000Z"));
    const { databasePath, repo } = createManagedTaskRepo();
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

  });

  it("returns the latest successful task for a normalized URL", () => {
    vi.useFakeTimers();
    const { repo } = createManagedTaskRepo();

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

  });

  it("returns null when no successful task exists for a normalized URL", () => {
    vi.useFakeTimers();
    const { repo } = createManagedTaskRepo();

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

  });

  it("throws when updating a task id that does not exist", () => {
    vi.useFakeTimers();
    const { repo } = createManagedTaskRepo();

    expect(() =>
      repo.update({
        id: "missing-task-id",
        status: "writing"
      })
    ).toThrowError(/missing-task-id/);
  });

  it("rejects invalid statuses at the SQLite boundary", () => {
    vi.useFakeTimers();
    const { databasePath } = createManagedTaskRepo();
    const db = new Database(databasePath);
    registerCleanupTask(() => {
      db.close();
    });
    expect(() =>
      db.prepare(
        `INSERT INTO archive_tasks (
          id,
          source_url,
          normalized_url,
          status,
          requested_by,
          requested_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        "bad-status-task",
        "https://mp.weixin.qq.com/s/example?bad=1",
        "https://mp.weixin.qq.com/s/example",
        "bogus_status",
        "ou_test_user",
        "2026-05-25T09:00:00.000Z",
        "2026-05-25T09:00:00.000Z"
      )
    ).toThrow();
  });

  it("closes the database if migration initialization fails", () => {
    const { tempRoot, databasePath } = createTempDatabasePath();
    registerCleanupTask(() => {
      rmSync(tempRoot, { recursive: true, force: true });
    });

    mkdirSync(join(tempRoot, "nested", "archive"), { recursive: true });
    const db = new Database(databasePath);
    db.exec("CREATE TABLE archive_tasks (id TEXT PRIMARY KEY);");
    db.close();

    expect(() => createTaskRepo(databasePath)).toThrow();
    expect(() => rmSync(tempRoot, { recursive: true })).not.toThrow();
  });
});
