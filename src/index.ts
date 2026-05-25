import * as Lark from "@larksuiteoapi/node-sdk";
import { loadConfig } from "./config.js";
import { buildServer } from "./server.js";
import { createTaskRepo } from "./services/task-repo.js";
import { createTaskService } from "./services/task-service.js";
import { fetchWechatArticle } from "./services/wechat-fetcher.js";
import { createFeishuDoc } from "./services/feishu-writer.js";
import { replyToFeishuMessage } from "./services/feishu-replier.js";
import { extractWechatArticleUrl } from "./services/message-parser.js";

function extractMessageText(content: string): string {
  try {
    const parsed = JSON.parse(content) as { text?: string };
    return parsed.text ?? content;
  } catch {
    return content;
  }
}

type IncomingFeishuMessage = {
  content: string;
  chatId: string;
  requestedBy: string;
};

type IncomingFeishuHandlers = {
  archiveLink: (
    normalizedUrl: string,
    requestedBy: string
  ) => Promise<
    | { status: "success"; docUrl: string }
    | { status: "failed_retryable"; error: string }
  >;
  reply: (text: string, chatId: string) => Promise<void>;
};

export async function handleIncomingFeishuMessage(
  message: IncomingFeishuMessage,
  handlers: IncomingFeishuHandlers
): Promise<void> {
  const messageText = extractMessageText(message.content);
  const url = extractWechatArticleUrl(messageText);

  if (!url) {
    return;
  }

  await handlers.reply("Received. Archiving to Feishu wiki now...", message.chatId);

  const result = await handlers.archiveLink(url, message.requestedBy);

  if (result.status === "success") {
    await handlers.reply(`Archive complete: ${result.docUrl}`, message.chatId);
    return;
  }

  await handlers.reply(`Archive failed: ${result.error}`, message.chatId);
}

export async function startServer() {
  const config = loadConfig();
  const app = buildServer();
  const repo = createTaskRepo(config.databasePath);
  const service = createTaskService(
    repo,
    (url) => fetchWechatArticle(url, config.chromeExecutablePath),
    (article) =>
      createFeishuDoc(article, {
        appId: config.feishu.appId,
        appSecret: config.feishu.appSecret,
        baseUrl: config.feishu.replyBaseUrl,
        docFolderToken: config.feishu.docFolderToken,
        wikiNodeToken: config.feishu.wikiNodeToken
      }),
    async () => undefined
  );

  const replyConfig = {
    appId: config.feishu.appId,
    appSecret: config.feishu.appSecret,
    baseUrl: config.feishu.replyBaseUrl
  };

  const wsClient = new Lark.WSClient({
    appId: config.feishu.appId,
    appSecret: config.feishu.appSecret,
    loggerLevel: Lark.LoggerLevel.info
  });

  const eventDispatcher = new Lark.EventDispatcher(
    config.feishu.encryptKey
      ? { encryptKey: config.feishu.encryptKey }
      : {}
  ).register({
    "im.message.receive_v1": async (data) => {
      void handleIncomingFeishuMessage(
        {
          content: data.message.content,
          chatId: data.message.chat_id,
          requestedBy: data.sender.sender_id?.open_id ?? "unknown"
        },
        {
          archiveLink: service.archiveLink,
          reply: (text, chatId) =>
            replyToFeishuMessage(text, chatId, replyConfig)
        }
      ).catch(async (error) => {
        const message =
          error instanceof Error ? error.message : "Unknown error";
        await replyToFeishuMessage(
          `Archive failed: ${message}`,
          data.message.chat_id,
          replyConfig
        );
      });
    }
  });

  await app.listen({ host: config.host, port: config.port });
  await wsClient.start({ eventDispatcher });

  return { app, repo, wsClient };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startServer().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
