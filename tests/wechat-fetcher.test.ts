import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseWechatArticleHtml } from "../src/services/wechat-fetcher.js";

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
      contentHtml: "<p>第一段内容</p><p>第二段内容</p>",
      sourceUrl: "https://mp.weixin.qq.com/s/abc123"
    });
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
