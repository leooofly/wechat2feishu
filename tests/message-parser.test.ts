import { describe, expect, it } from "vitest";
import { extractWechatArticleUrl } from "../src/services/message-parser.js";

describe("extractWechatArticleUrl", () => {
  it("extracts a WeChat article URL from plain text", () => {
    const url = extractWechatArticleUrl(
      "请保存这个链接 https://mp.weixin.qq.com/s/abc123"
    );

    expect(url).toBe("https://mp.weixin.qq.com/s/abc123");
  });

  it("normalizes tracking parameters out of the URL", () => {
    const url = extractWechatArticleUrl(
      "https://mp.weixin.qq.com/s/abc123?foo=1&bar=2#wechat_redirect"
    );

    expect(url).toBe("https://mp.weixin.qq.com/s/abc123");
  });

  it("returns null when no WeChat article URL exists", () => {
    const url = extractWechatArticleUrl("https://example.com");

    expect(url).toBeNull();
  });
});
