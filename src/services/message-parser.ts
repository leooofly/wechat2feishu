const WECHAT_ARTICLE_URL_PATTERN = /https?:\/\/mp\.weixin\.qq\.com\/s\/[^\s]+/i;

export function extractWechatArticleUrl(input: string): string | null {
  const match = input.match(WECHAT_ARTICLE_URL_PATTERN);

  if (!match) {
    return null;
  }

  const url = new URL(match[0]);
  url.search = "";
  url.hash = "";

  return url.toString().replace(/\/$/, "");
}
