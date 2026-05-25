export type LogLevel = "debug" | "info" | "warn" | "error";

export type AppConfig = {
  port: number;
  host: string;
  logLevel: LogLevel;
  databasePath: string;
  chromeExecutablePath: string;
  feishu: {
    appId: string;
    appSecret: string;
    verificationToken: string;
    encryptKey: string;
    replyBaseUrl: string;
    docFolderToken: string;
    wikiNodeToken: string;
  };
};

export type TaskStatus =
  | "received"
  | "fetching"
  | "writing"
  | "success"
  | "failed_retryable"
  | "failed_final";

export type ArchiveTask = {
  id: string;
  sourceUrl: string;
  normalizedUrl: string;
  status: TaskStatus;
  title: string | null;
  accountName: string | null;
  author: string | null;
  publishTime: string | null;
  feishuDocId: string | null;
  feishuDocUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  requestedBy: string;
  requestedAt: string;
  updatedAt: string;
};

export type ParsedArticle = {
  title: string;
  accountName: string | null;
  author: string | null;
  publishTime: string | null;
  contentHtml: string;
  sourceUrl: string;
};
