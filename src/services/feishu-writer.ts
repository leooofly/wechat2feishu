import { load } from "cheerio";
import type { ParsedArticle } from "../types.js";
import { feishuApiRequest, type FeishuApiConfig } from "./feishu-api.js";

function renderMetadataLine(label: string, value: string): string {
  return `- ${label}: ${value}`;
}

export function renderDocumentMarkdown(article: ParsedArticle): string {
  return [
    `# ${article.title}`,
    "",
    renderMetadataLine("Source URL", article.sourceUrl),
    renderMetadataLine("Account", article.accountName ?? "Unknown"),
    renderMetadataLine("Author", article.author ?? "Unknown"),
    renderMetadataLine("Publish Time", article.publishTime ?? "Unknown"),
    renderMetadataLine("Archived At", new Date().toISOString()),
    "",
    article.contentHtml
  ].join("\n");
}

type FeishuWriterConfig = FeishuApiConfig & {
  docFolderToken: string;
};

type CreateDocumentResponse = {
  document: {
    document_id: string;
    revision_id?: number;
    url?: string;
  };
};

type CreateChildrenResponse = Record<string, unknown>;

function extractBodyLines(contentHtml: string): string[] {
  const $ = load(contentHtml);
  const bodyLines = $("p, section, blockquote, li, h1, h2, h3, h4, h5, h6")
    .toArray()
    .flatMap((node) => {
      const text = $(node).text().trim();
      return text ? [text] : [];
    });

  if (bodyLines.length > 0) {
    return bodyLines;
  }

  const fallbackText = $.root().text().trim();
  return fallbackText ? [fallbackText] : [];
}

function toParagraphBlocks(article: ParsedArticle): Array<Record<string, unknown>> {
  const metadataLines = [
    `Source URL: ${article.sourceUrl}`,
    `Account: ${article.accountName ?? "Unknown"}`,
    `Author: ${article.author ?? "Unknown"}`,
    `Publish Time: ${article.publishTime ?? "Unknown"}`,
    `Archived At: ${new Date().toISOString()}`
  ];
  const bodyLines = extractBodyLines(article.contentHtml);

  return [...metadataLines, ...bodyLines].map((line) => ({
    block_type: 2,
    text: {
      elements: [
        {
          text_run: {
            content: line
          }
        }
      ],
      style: {}
    }
  }));
}

function fallbackDocUrl(documentId: string): string {
  return `https://my.feishu.cn/docx/${documentId}`;
}

export async function createFeishuDoc(
  article: ParsedArticle,
  config: FeishuWriterConfig
): Promise<{
  docId: string;
  docUrl: string;
}> {
  const createData = await feishuApiRequest<CreateDocumentResponse>(
    config,
    "/open-apis/docx/v1/documents",
    {
      method: "POST",
      body: JSON.stringify({
        title: article.title,
        folder_token: config.docFolderToken
      })
    }
  );

  const documentId = createData.document.document_id;
  const blocks = toParagraphBlocks(article);

  await feishuApiRequest<CreateChildrenResponse>(
    config,
    `/open-apis/docx/v1/documents/${documentId}/blocks/${documentId}/children`,
    {
      method: "POST",
      body: JSON.stringify({
        index: 0,
        children: blocks
      })
    }
  );

  return {
    docId: documentId,
    docUrl: createData.document.url ?? fallbackDocUrl(documentId)
  };
}
