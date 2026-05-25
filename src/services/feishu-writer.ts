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
const BODY_TEXT_SELECTOR = "p, blockquote, li, h1, h2, h3, h4, h5, h6, figcaption, pre";
const MAX_BLOCK_TEXT_LENGTH = 450;
const DOCX_CHILDREN_BATCH_SIZE = 20;

function normalizeBlockText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function splitIntoBlockSizedChunks(text: string): string[] {
  const normalized = normalizeBlockText(text);

  if (!normalized) {
    return [];
  }

  const chunks: string[] = [];
  let remaining = normalized;

  while (remaining.length > MAX_BLOCK_TEXT_LENGTH) {
    let splitIndex = remaining.lastIndexOf(" ", MAX_BLOCK_TEXT_LENGTH);

    if (splitIndex < MAX_BLOCK_TEXT_LENGTH * 0.6) {
      splitIndex = MAX_BLOCK_TEXT_LENGTH;
    }

    chunks.push(remaining.slice(0, splitIndex).trim());
    remaining = remaining.slice(splitIndex).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

function extractBodyLines(contentHtml: string): string[] {
  const $ = load(contentHtml);
  const bodyLines = $(BODY_TEXT_SELECTOR)
    .toArray()
    .flatMap((node) => {
      const text = normalizeBlockText($(node).text());
      return text ? [text] : [];
    });

  if (bodyLines.length > 0) {
    return bodyLines.filter((line, index) => line !== bodyLines[index - 1]);
  }

  const fallbackText = normalizeBlockText($.root().text());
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

  return [...metadataLines, ...bodyLines].flatMap((line) =>
    splitIntoBlockSizedChunks(line).map((chunk) => ({
      block_type: 2,
      text: {
        elements: [
          {
            text_run: {
              content: chunk
            }
          }
        ],
        style: {}
      }
    }))
  );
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

  for (let index = 0; index < blocks.length; index += DOCX_CHILDREN_BATCH_SIZE) {
    await feishuApiRequest<CreateChildrenResponse>(
      config,
      `/open-apis/docx/v1/documents/${documentId}/blocks/${documentId}/children`,
      {
        method: "POST",
        body: JSON.stringify({
          index: -1,
          children: blocks.slice(index, index + DOCX_CHILDREN_BATCH_SIZE)
        })
      }
    );
  }

  return {
    docId: documentId,
    docUrl: createData.document.url ?? fallbackDocUrl(documentId)
  };
}
