import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  parseWechatArticleHtml,
  waitForWechatArticleDom
} from "../src/services/wechat-fetcher.js";

describe("parseWechatArticleHtml", () => {
  it("extracts article metadata and content from WeChat-style HTML", () => {
    const html = readFileSync(
      new URL("../fixtures/wechat-article.html", import.meta.url),
      "utf8"
    );

    const article = parseWechatArticleHtml(
      html,
      "https://mp.weixin.qq.com/s/abc123"
    );

    expect(article).toEqual({
      title: "测试文章标题",
      accountName: "测试公众号",
      author: null,
      publishTime: "2026-05-25",
      contentHtml:
        "<p>第一段内容</p>\n      <p>第二段内容</p>\n      <p><span>保留</span> <span>内联空格</span></p>",
      sourceUrl: "https://mp.weixin.qq.com/s/abc123"
    });
  });

  it("preserves meaningful whitespace between inline elements", () => {
    const article = parseWechatArticleHtml(
      [
        "<html>",
        '  <body><h1 id="activity-name">Inline test</h1>',
        '    <div id="js_content"><p><span>Hello</span> <span>world</span></p></div>',
        "  </body>",
        "</html>"
      ].join("\n"),
      "https://mp.weixin.qq.com/s/inline"
    );

    expect(article.contentHtml).toContain("<span>Hello</span> <span>world</span>");
  });

  it("throws when required article fields cannot be extracted", () => {
    expect(() =>
      parseWechatArticleHtml(
        "<html><body><div>missing article markers</div></body></html>",
        "https://mp.weixin.qq.com/s/missing"
      )
    ).toThrowError(/extract article content/i);
  });
});

describe("waitForWechatArticleDom", () => {
  it("waits for article content text instead of relying on network idle", async () => {
    const waitForSelector = vi.fn(async () => undefined);
    const waitForFunction = vi.fn(async () => undefined);

    await waitForWechatArticleDom({
      waitForSelector,
      waitForFunction
    });

    expect(waitForSelector).toHaveBeenCalledWith("#js_content", {
      timeout: 15_000
    });
    expect(waitForFunction).toHaveBeenCalledWith(
      expect.any(Function),
      { timeout: 15_000 }
    );
  });
});
