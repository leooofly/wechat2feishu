import { describe, expect, it, vi } from "vitest";
import {
  buildDocxContentNodes,
  renderDocumentMarkdown
} from "../src/services/feishu-writer.js";

describe("renderDocumentMarkdown", () => {
  it("renders metadata above the article body", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T16:30:00.000Z"));

    const output = renderDocumentMarkdown({
      title: "Article Title",
      accountName: "Account A",
      author: "Author A",
      publishTime: "2026-05-25",
      contentHtml: "<p>Body paragraph</p>",
      sourceUrl: "https://mp.weixin.qq.com/s/abc123"
    });

    expect(output).toContain("# Article Title");
    expect(output).toContain("- Source URL: https://mp.weixin.qq.com/s/abc123");
    expect(output).toContain("- Account: Account A");
    expect(output).toContain("- Author: Author A");
    expect(output).toContain("- Publish Time: 2026-05-25");
    expect(output).toContain("- Archived At: 2026-05-25T16:30:00.000Z");
    expect(output).toContain("<p>Body paragraph</p>");

    vi.useRealTimers();
  });

  it("keeps rendered markdown body unchanged for nested article html", () => {
    const output = renderDocumentMarkdown({
      title: "Nested Article",
      accountName: "Account B",
      author: "Author B",
      publishTime: "2026-05-25",
      contentHtml:
        "<section><p>First paragraph</p><p>Second paragraph</p></section>",
      sourceUrl: "https://mp.weixin.qq.com/s/nested"
    });

    expect(output).toContain(
      "<section><p>First paragraph</p><p>Second paragraph</p></section>"
    );
  });

  it("extracts text and image nodes in document order", () => {
    const nodes = buildDocxContentNodes(
      [
        "<section>",
        "  <p>Intro paragraph</p>",
        '  <figure><img src=\"https://example.com/a.png\" alt=\"Image A\" /></figure>',
        "  <blockquote>Quoted text</blockquote>",
        '  <p><img data-src=\"https://example.com/b.jpg\" /></p>',
        "</section>"
      ].join("\n")
    );

    expect(nodes).toEqual([
      { kind: "text", text: "Intro paragraph" },
      {
        kind: "image",
        src: "https://example.com/a.png",
        alt: "Image A"
      },
      { kind: "text", text: "Quoted text" },
      {
        kind: "image",
        src: "https://example.com/b.jpg",
        alt: null
      }
    ]);
  });
});
