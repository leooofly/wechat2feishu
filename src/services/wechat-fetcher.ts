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

function readText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
}

function readHtmlFragment(value: string | null | undefined): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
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
      return Boolean(content?.textContent?.trim());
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
  const contentHtml = readHtmlFragment($("#js_content").html());

  if (!title || !contentHtml) {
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
