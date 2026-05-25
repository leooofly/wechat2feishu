import { describe, expect, it, vi } from "vitest";
import { renderDocumentMarkdown } from "../src/services/feishu-writer.js";

describe("renderDocumentMarkdown", () => {
  it("renders metadata above the article body", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T16:30:00.000Z"));

    const output = renderDocumentMarkdown({
      title: "文章标题",
      accountName: "公众号A",
      author: "作者A",
      publishTime: "2026-05-25",
      contentHtml: "<p>正文段落</p>",
      sourceUrl: "https://mp.weixin.qq.com/s/abc123"
    });

    expect(output).toContain("# 文章标题");
    expect(output).toContain("- 原始链接: https://mp.weixin.qq.com/s/abc123");
    expect(output).toContain("- 公众号: 公众号A");
    expect(output).toContain("- 作者: 作者A");
    expect(output).toContain("- 发布时间: 2026-05-25");
    expect(output).toContain("- 抓取时间: 2026-05-25T16:30:00.000Z");
    expect(output).toContain("<p>正文段落</p>");

    vi.useRealTimers();
  });
});
