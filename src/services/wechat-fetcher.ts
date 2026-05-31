import { load } from "cheerio";
import puppeteer from "puppeteer";
import type { ParsedArticle } from "../types.js";

const BROWSER_ARGS = [
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--lang=zh-CN"
] as const;

const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";
const ARTICLE_DOM_TIMEOUT_MS = 15_000;
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]);
const MEDIA_TAGS = new Set([
  "audio",
  "canvas",
  "embed",
  "iframe",
  "img",
  "object",
  "picture",
  "source",
  "svg",
  "video"
]);

function readText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
}

type MeaningfulDomNode = {
  textContent?: string | null;
  tagName?: string | null;
  children?: ArrayLike<MeaningfulDomNode>;
};

function hasMeaningfulDomContent(element: MeaningfulDomNode): boolean {
  if (element.textContent?.trim()) {
    return true;
  }

  for (const child of Array.from(element.children ?? [])) {
    const tagName = child.tagName?.toLowerCase();

    if (tagName && MEDIA_TAGS.has(tagName)) {
      return true;
    }

    if (hasMeaningfulDomContent(child)) {
      return true;
    }
  }

  return false;
}

function hasMeaningfulCheerioContent(fragment: string): boolean {
  const $ = load(fragment);

  function hasMeaningfulNode(node: Parameters<typeof $>[0]): boolean {
    const text = $(node).text().trim();

    if (text) {
      return true;
    }

    for (const child of $(node).children().toArray()) {
      if (MEDIA_TAGS.has(child.tagName)) {
        return true;
      }

      if (hasMeaningfulNode(child)) {
        return true;
      }
    }

    return false;
  }

  return $.root()
    .contents()
    .toArray()
    .some((node) => {
      if (node.type === "text") {
        return Boolean(node.data?.trim());
      }

      if (node.type !== "tag") {
        return false;
      }

      if (MEDIA_TAGS.has(node.tagName)) {
        return true;
      }

      return hasMeaningfulNode(node);
    });
}

function extractRawElementInnerHtml(html: string, elementId: string): string | null {
  const openingTagPattern = new RegExp(
    `<([a-zA-Z][\\w:-]*)\\b[^>]*\\bid=(["'])${elementId}\\2[^>]*>`,
    "i"
  );
  const openingTagMatch = openingTagPattern.exec(html);

  if (!openingTagMatch || openingTagMatch.index < 0) {
    return null;
  }

  const tagName = openingTagMatch[1].toLowerCase();
  const contentStart = openingTagMatch.index + openingTagMatch[0].length;
  const tagPattern = /<\/?([a-zA-Z][\w:-]*)\b[^>]*>/g;

  tagPattern.lastIndex = contentStart;

  let depth = 1;
  let tagMatch: RegExpExecArray | null;

  while ((tagMatch = tagPattern.exec(html)) !== null) {
    const matchedTagName = tagMatch[1].toLowerCase();

    if (matchedTagName !== tagName) {
      continue;
    }

    const matchedTag = tagMatch[0];

    if (matchedTag.startsWith("</")) {
      depth -= 1;

      if (depth === 0) {
        // Normalize line endings so parsed content is stable across platforms.
        return html.slice(contentStart, tagMatch.index).replace(/\r\n?/g, "\n");
      }

      continue;
    }

    if (VOID_TAGS.has(matchedTagName) || matchedTag.endsWith("/>")) {
      continue;
    }

    depth += 1;
  }

  return null;
}

type WaitForWechatArticleDomPage = {
  waitForSelector: (
    selector: string,
    options: { timeout: number }
  ) => Promise<unknown>;
  waitForFunction: (
    pageFunction: () => boolean,
    options: { timeout: number }
  ) => Promise<unknown>;
};

export async function waitForWechatArticleDom(
  page: WaitForWechatArticleDomPage
): Promise<void> {
  await page.waitForSelector("#js_content", {
    timeout: ARTICLE_DOM_TIMEOUT_MS
  });
  await page.waitForFunction(
    () => {
      const content = document.querySelector("#js_content");

      if (!content) {
        return false;
      }

      const mediaTags = new Set([
        "audio",
        "canvas",
        "embed",
        "iframe",
        "img",
        "object",
        "picture",
        "source",
        "svg",
        "video"
      ]);
      const hasMeaningfulContent = (
        element: Element & { children: HTMLCollectionOf<Element> }
      ): boolean => {
        if (element.textContent?.trim()) {
          return true;
        }

        for (const child of Array.from(element.children)) {
          if (mediaTags.has(child.tagName.toLowerCase())) {
            return true;
          }

          if (hasMeaningfulContent(child)) {
            return true;
          }
        }

        return false;
      };

      return hasMeaningfulContent(content);
    },
    { timeout: ARTICLE_DOM_TIMEOUT_MS }
  );
}

export function parseWechatArticleHtml(
  html: string,
  sourceUrl: string
): ParsedArticle {
  const $ = load(html);
  const title = readText($("#activity-name").text()) ?? readText($("h1").first().text());
  const accountName =
    readText($("#js_name").text()) ??
    readText($('meta[property="og:article:author"]').attr("content"));
  const publishTime =
    readText($("#publish_time").text()) ??
    readText($('meta[property="article:published_time"]').attr("content"));
  const contentHtml = extractRawElementInnerHtml(html, "js_content");

  if (!title || !contentHtml || !hasMeaningfulCheerioContent(contentHtml)) {
    throw new Error("Unable to extract article content");
  }

  return {
    title,
    accountName,
    author: null,
    publishTime,
    contentHtml,
    sourceUrl
  };
}

export async function fetchWechatArticle(
  sourceUrl: string,
  executablePath: string
): Promise<ParsedArticle> {
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: [...BROWSER_ARGS]
  });

  try {
    const page = await browser.newPage();

    await page.setUserAgent(DEFAULT_USER_AGENT);
    await page.setExtraHTTPHeaders({
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
    });
    await page.goto(sourceUrl, {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });
    await waitForWechatArticleDom(page);

    return parseWechatArticleHtml(await page.content(), sourceUrl);
  } finally {
    await browser.close();
  }
}
