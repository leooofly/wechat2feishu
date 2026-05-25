import { basename, extname } from "node:path";
import { load } from "cheerio";
import type { ParsedArticle } from "../types.js";
import {
  feishuApiRequest,
  getTenantAccessToken,
  type FeishuApiConfig
} from "./feishu-api.js";

type DocxTextNode = {
  kind: "text";
  text: string;
};

type DocxImageNode = {
  kind: "image";
  src: string;
  alt: string | null;
};

export type DocxContentNode = DocxTextNode | DocxImageNode;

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
  wikiNodeToken: string;
};

type CreateDocumentResponse = {
  document: {
    document_id: string;
    revision_id?: number;
    url?: string;
  };
};

type CreateChildrenResponse = {
  children: Array<{
    block_id: string;
    block_type: number;
  }>;
};

type UploadMediaResponse = {
  file_token: string;
};

type WikiGetNodeResponse = {
  node: {
    space_id: string;
    node_token: string;
  };
};

type MoveDocToWikiResponse = {
  wiki_token?: string;
  task_id?: string;
};

type WikiTaskResponse = {
  task?: {
    move_result?: Array<{
      status?: number;
      status_msg?: string;
      node?: {
        node_token?: string;
      };
    }>;
  };
};

const BODY_TEXT_SELECTOR =
  "p, blockquote, li, h1, h2, h3, h4, h5, h6, figcaption, pre";
const BLOCK_TEXT_SELECTOR = `${BODY_TEXT_SELECTOR}, img`;
const MAX_BLOCK_TEXT_LENGTH = 450;
const DOCX_CHILDREN_BATCH_SIZE = 20;
const TEXT_BLOCK_TYPE = 2;
const IMAGE_BLOCK_TYPE = 27;
const IMAGE_ACCEPT_HEADER = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
const WECHAT_FETCH_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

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

function resolveImageSource(
  rawSrc: string | null | undefined,
  sourceUrl: string
): string | null {
  const value = rawSrc?.trim();

  if (!value) {
    return null;
  }

  try {
    return new URL(value, sourceUrl).toString();
  } catch {
    return null;
  }
}

function isTopLevelTextBlock(
  $: ReturnType<typeof load>,
  node: Parameters<ReturnType<typeof load>>[0]
): boolean {
  return $(node).parents(BODY_TEXT_SELECTOR).length === 0;
}

export function buildDocxContentNodes(
  contentHtml: string,
  sourceUrl = "https://mp.weixin.qq.com/"
): DocxContentNode[] {
  const $ = load(contentHtml);
  const nodes: DocxContentNode[] = [];

  $(BLOCK_TEXT_SELECTOR)
    .toArray()
    .forEach((node) => {
      if (node.type !== "tag") {
        return;
      }

      if (node.tagName === "img") {
        const src = resolveImageSource(
          $(node).attr("data-src") ?? $(node).attr("src"),
          sourceUrl
        );

        if (!src) {
          return;
        }

        nodes.push({
          kind: "image",
          src,
          alt: normalizeBlockText($(node).attr("alt") ?? "") || null
        });
        return;
      }

      if (!isTopLevelTextBlock($, node)) {
        return;
      }

      const text = normalizeBlockText($(node).text());

      if (!text) {
        return;
      }

      nodes.push({
        kind: "text",
        text
      });
    });

  return nodes;
}

function buildMetadataNodes(article: ParsedArticle): DocxTextNode[] {
  return [
    { kind: "text", text: `Source URL: ${article.sourceUrl}` },
    { kind: "text", text: `Account: ${article.accountName ?? "Unknown"}` },
    { kind: "text", text: `Author: ${article.author ?? "Unknown"}` },
    { kind: "text", text: `Publish Time: ${article.publishTime ?? "Unknown"}` },
    { kind: "text", text: `Archived At: ${new Date().toISOString()}` }
  ];
}

function toBlockPayload(node: DocxContentNode): Record<string, unknown>[] {
  if (node.kind === "image") {
    return [
      {
        block_type: IMAGE_BLOCK_TYPE,
        image: node.alt ? { caption: { content: node.alt } } : {}
      }
    ];
  }

  return splitIntoBlockSizedChunks(node.text).map((chunk) => ({
    block_type: TEXT_BLOCK_TYPE,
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
  }));
}

function inferImageExtension(contentType: string | null, sourceUrl: string): string {
  const fromPath = extname(new URL(sourceUrl).pathname).toLowerCase();

  if (fromPath) {
    return fromPath;
  }

  switch (contentType?.split(";")[0].trim().toLowerCase()) {
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "image/gif":
      return ".gif";
    case "image/bmp":
      return ".bmp";
    case "image/svg+xml":
      return ".svg";
    default:
      return ".jpg";
  }
}

async function downloadImageAsset(
  imageUrl: string,
  referer: string
): Promise<{
  bytes: Uint8Array;
  fileName: string;
}> {
  const response = await fetch(imageUrl, {
    headers: {
      Accept: IMAGE_ACCEPT_HEADER,
      Referer: referer,
      "User-Agent": WECHAT_FETCH_USER_AGENT
    }
  });

  if (!response.ok) {
    throw new Error(`Image download failed: ${response.status}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());

  if (bytes.byteLength === 0) {
    throw new Error("Image download failed: empty body");
  }

  const extension = inferImageExtension(response.headers.get("content-type"), imageUrl);
  const stem = basename(new URL(imageUrl).pathname, extname(new URL(imageUrl).pathname)) || "image";

  return {
    bytes,
    fileName: `${stem}${extension}`
  };
}

async function uploadDocxImage(
  imageBlockId: string,
  documentId: string,
  image: DocxImageNode,
  article: ParsedArticle,
  config: FeishuWriterConfig
): Promise<string> {
  const accessToken = await getTenantAccessToken(config);

  const asset = await downloadImageAsset(image.src, article.sourceUrl);
  const form = new FormData();

  form.set("file_name", asset.fileName);
  form.set("parent_type", "docx_image");
  form.set("parent_node", imageBlockId);
  form.set("size", String(asset.bytes.byteLength));
  form.set("extra", JSON.stringify({ drive_route_token: documentId }));
  form.set(
    "file",
    new Blob([Buffer.from(asset.bytes)]),
    asset.fileName
  );

  const uploadResponse = await fetch(
    `${config.baseUrl}/open-apis/drive/v1/medias/upload_all`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`
      },
      body: form
    }
  );
  const uploadJson = (await uploadResponse.json()) as {
    code?: number;
    msg?: string;
    data?: UploadMediaResponse;
  };

  if (!uploadResponse.ok || uploadJson.code !== 0 || !uploadJson.data?.file_token) {
    throw new Error(
      `Feishu image upload failed: ${uploadResponse.status} ${uploadJson.msg ?? "unknown error"}`
    );
  }

  await feishuApiRequest<Record<string, unknown>>(
    config,
    `/open-apis/docx/v1/documents/${documentId}/blocks/${imageBlockId}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        replace_image: {
          token: uploadJson.data.file_token
        }
      })
    }
  );

  return uploadJson.data.file_token;
}

function fallbackDocUrl(documentId: string): string {
  return `https://my.feishu.cn/docx/${documentId}`;
}

async function resolveWikiParent(config: FeishuWriterConfig): Promise<{
  spaceId: string;
  nodeToken: string;
}> {
  const data = await feishuApiRequest<WikiGetNodeResponse>(
    config,
    `/open-apis/wiki/v2/spaces/get_node?token=${encodeURIComponent(config.wikiNodeToken)}`,
    {
      method: "GET"
    }
  );

  return {
    spaceId: data.node.space_id,
    nodeToken: data.node.node_token
  };
}

async function waitForWikiMoveResult(
  config: FeishuWriterConfig,
  taskId: string
): Promise<string> {
  const maxAttempts = 10;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const data = await feishuApiRequest<WikiTaskResponse>(
      config,
      `/open-apis/wiki/v2/tasks/${taskId}?task_type=move`,
      {
        method: "GET"
      }
    );

    const moveResult = data.task?.move_result?.[0];
    const wikiToken = moveResult?.node?.node_token;

    if (wikiToken) {
      return wikiToken;
    }

    if (moveResult?.status === -1) {
      throw new Error(
        `Wiki move failed: ${moveResult.status_msg ?? "unknown error"}`
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error("Timed out waiting for wiki move task");
}

async function moveDocumentToWiki(
  config: FeishuWriterConfig,
  documentId: string
): Promise<string> {
  const parent = await resolveWikiParent(config);
  const data = await feishuApiRequest<MoveDocToWikiResponse>(
    config,
    `/open-apis/wiki/v2/spaces/${parent.spaceId}/nodes/move_docs_to_wiki`,
    {
      method: "POST",
      body: JSON.stringify({
        parent_wiki_token: parent.nodeToken,
        obj_type: "docx",
        obj_token: documentId
      })
    }
  );

  if (data.wiki_token) {
    return data.wiki_token;
  }

  if (data.task_id) {
    return waitForWikiMoveResult(config, data.task_id);
  }

  throw new Error("Wiki move did not return a wiki token or task id");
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
  const contentNodes = [
    ...buildMetadataNodes(article),
    ...buildDocxContentNodes(article.contentHtml, article.sourceUrl)
  ];
  const blockEntries = contentNodes.flatMap((node) =>
    toBlockPayload(node).map((payload) => ({
      payload,
      sourceNode: node
    }))
  );

  for (
    let index = 0;
    index < blockEntries.length;
    index += DOCX_CHILDREN_BATCH_SIZE
  ) {
    const batch = blockEntries.slice(index, index + DOCX_CHILDREN_BATCH_SIZE);
    const batchPayload = batch.map((entry) => entry.payload);
    const createChildrenData = await feishuApiRequest<CreateChildrenResponse>(
      config,
      `/open-apis/docx/v1/documents/${documentId}/blocks/${documentId}/children`,
      {
        method: "POST",
        body: JSON.stringify({
          index: -1,
          children: batchPayload
        })
      }
    );

    const createdImageBlocks = createChildrenData.children.filter(
      (child) => child.block_type === IMAGE_BLOCK_TYPE
    );
    const imageNodes = batch
      .map((entry) => entry.sourceNode)
      .filter((node): node is DocxImageNode => node.kind === "image");

    for (let imageIndex = 0; imageIndex < imageNodes.length; imageIndex += 1) {
      const imageBlock = createdImageBlocks[imageIndex];
      const imageNode = imageNodes[imageIndex];

      if (!imageBlock || !imageNode) {
        continue;
      }

      await uploadDocxImage(
        imageBlock.block_id,
        documentId,
        imageNode,
        article,
        config
      );
    }
  }
  const wikiToken = await moveDocumentToWiki(config, documentId);

  return {
    docId: documentId,
    docUrl: `https://my.feishu.cn/wiki/${wikiToken}`
  };
}
