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
      title: "Test article title",
      accountName: "Test account",
      author: null,
      publishTime: "2026-05-25",
      contentHtml:
        "\n      <p>First paragraph</p>\n      <p>Second paragraph</p>\n      <p><span>Keep</span> <span>inline spacing</span></p>\n    ",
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

  it("preserves boundary whitespace in the extracted fragment", () => {
    const article = parseWechatArticleHtml(
      [
        "<html>",
        '  <body><h1 id="activity-name">Boundary test</h1>',
        '    <div id="js_content">  <p>Alpha</p>\n<p>Beta</p>  </div>',
        "  </body>",
        "</html>"
      ].join("\n"),
      "https://mp.weixin.qq.com/s/boundary"
    );

    expect(article.contentHtml).toBe("  <p>Alpha</p>\n<p>Beta</p>  ");
  });

  it("accepts media-heavy content when text is absent", () => {
    const article = parseWechatArticleHtml(
      [
        "<html>",
        '  <body><h1 id="activity-name">Media article</h1>',
        '    <div id="js_content"><p><img src="hero.jpg" alt="" /></p></div>',
        "  </body>",
        "</html>"
      ].join("\n"),
      "https://mp.weixin.qq.com/s/media"
    );

    expect(article.contentHtml).toContain('<img src="hero.jpg" alt=""');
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
  it("waits for article content text or meaningful child content", async () => {
    const waitForSelector = vi.fn(async () => undefined);
    let readinessCheck: (() => boolean) | undefined;
    const waitForFunction = vi.fn(async (pageFunction: () => boolean) => {
      readinessCheck = pageFunction;
      return undefined;
    });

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

    expect(readinessCheck).toBeTypeOf("function");

    const originalDocument = globalThis.document;

    try {
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: {
          querySelector(selector: string) {
            if (selector === "#js_content") {
              return {
                textContent: "",
                children: [{ tagName: "IMG", children: [] }]
              };
            }

            return null;
          }
        }
      });

      expect(readinessCheck?.()).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: originalDocument
      });
    }
  });
});
