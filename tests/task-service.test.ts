import { describe, expect, it, vi } from "vitest";
import { createTaskService } from "../src/services/task-service.js";

describe("task service", () => {
  it("returns an existing document when the URL is already archived", async () => {
    const repo = {
      findSuccessfulByNormalizedUrl: vi.fn().mockReturnValue({
        feishuDocUrl: "https://feishu.cn/doc/123"
      }),
      create: vi.fn(),
      update: vi.fn()
    };
    const reply = vi.fn(async () => undefined);

    const service = createTaskService(
      repo as never,
      vi.fn() as never,
      vi.fn() as never,
      reply
    );
    const result = await service.archiveLink(
      "https://mp.weixin.qq.com/s/abc123",
      "ou_xxx"
    );

    expect(result.status).toBe("success");
    expect(result.docUrl).toBe("https://feishu.cn/doc/123");
    expect(reply).toHaveBeenCalledWith("Already archived: https://feishu.cn/doc/123");
  });

  it("runs the fetch-write-success flow for a new task", async () => {
    const repo = {
      findSuccessfulByNormalizedUrl: vi.fn().mockReturnValue(null),
      create: vi.fn().mockReturnValue({ id: "task-1" }),
      update: vi.fn()
    };
    const fetchArticle = vi.fn(async () => ({
      title: "Article Title",
      accountName: "Account A",
      author: "Author A",
      publishTime: "2026-05-25",
      contentHtml: "<p>Body</p>",
      sourceUrl: "https://mp.weixin.qq.com/s/abc123"
    }));
    const writeDoc = vi.fn(async () => ({
      docId: "doc-1",
      docUrl: "https://feishu.cn/docx/doc-1"
    }));
    const reply = vi.fn(async () => undefined);

    const service = createTaskService(
      repo as never,
      fetchArticle,
      writeDoc,
      reply
    );
    const result = await service.archiveLink(
      "https://mp.weixin.qq.com/s/abc123",
      "ou_xxx"
    );

    expect(result).toEqual({
      status: "success",
      docUrl: "https://feishu.cn/docx/doc-1"
    });
    expect(repo.create).toHaveBeenCalledWith({
      sourceUrl: "https://mp.weixin.qq.com/s/abc123",
      normalizedUrl: "https://mp.weixin.qq.com/s/abc123",
      requestedBy: "ou_xxx"
    });
    expect(repo.update).toHaveBeenNthCalledWith(1, {
      id: "task-1",
      status: "fetching"
    });
    expect(repo.update).toHaveBeenNthCalledWith(2, {
      id: "task-1",
      status: "writing",
      title: "Article Title",
      accountName: "Account A",
      author: "Author A",
      publishTime: "2026-05-25"
    });
    expect(repo.update).toHaveBeenNthCalledWith(3, {
      id: "task-1",
      status: "success",
      feishuDocId: "doc-1",
      feishuDocUrl: "https://feishu.cn/docx/doc-1"
    });
    expect(reply).toHaveBeenCalledWith(
      "Archive complete: https://feishu.cn/docx/doc-1"
    );
  });

  it("marks failures as retryable and replies with the error", async () => {
    const repo = {
      findSuccessfulByNormalizedUrl: vi.fn().mockReturnValue(null),
      create: vi.fn().mockReturnValue({ id: "task-1" }),
      update: vi.fn()
    };
    const reply = vi.fn(async () => undefined);

    const service = createTaskService(
      repo as never,
      vi.fn(async () => {
        throw new Error("fetch exploded");
      }),
      vi.fn() as never,
      reply
    );
    const result = await service.archiveLink(
      "https://mp.weixin.qq.com/s/abc123",
      "ou_xxx"
    );

    expect(result).toEqual({
      status: "failed_retryable",
      error: "fetch exploded"
    });
    expect(repo.update).toHaveBeenNthCalledWith(1, {
      id: "task-1",
      status: "fetching"
    });
    expect(repo.update).toHaveBeenNthCalledWith(2, {
      id: "task-1",
      status: "failed_retryable",
      errorCode: "archive_failed",
      errorMessage: "fetch exploded"
    });
    expect(reply).toHaveBeenCalledWith("Archive failed: fetch exploded");
  });
});
