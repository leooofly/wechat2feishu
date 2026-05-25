import type { ParsedArticle } from "../types.js";

function renderMetadataLine(label: string, value: string): string {
  return `- ${label}: ${value}`;
}

export function renderDocumentMarkdown(article: ParsedArticle): string {
  return [
    `# ${article.title}`,
    "",
    renderMetadataLine("原始链接", article.sourceUrl),
    renderMetadataLine("公众号", article.accountName ?? "未知"),
    renderMetadataLine("作者", article.author ?? "未知"),
    renderMetadataLine("发布时间", article.publishTime ?? "未知"),
    renderMetadataLine("抓取时间", new Date().toISOString()),
    "",
    article.contentHtml
  ].join("\n");
}

export async function createFeishuDoc(): Promise<{
  docId: string;
  docUrl: string;
}> {
  throw new Error("Not implemented yet");
}
