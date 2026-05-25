import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import type { AppConfig, LogLevel } from "./types.js";

loadDotenv();

const logLevelSchema = z.enum(["debug", "info", "warn", "error"]);

const configSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().min(1).default("0.0.0.0"),
  LOG_LEVEL: logLevelSchema.default("info"),
  DATABASE_PATH: z.string().min(1),
  CHROME_EXECUTABLE_PATH: z.string().min(1),
  FEISHU_APP_ID: z.string().min(1),
  FEISHU_APP_SECRET: z.string().min(1),
  FEISHU_BOT_VERIFICATION_TOKEN: z.string().min(1),
  FEISHU_BOT_ENCRYPT_KEY: z.string().default(""),
  FEISHU_REPLY_BASE_URL: z.string().url(),
  FEISHU_DOC_FOLDER_TOKEN: z.string().min(1),
  FEISHU_WIKI_NODE_TOKEN: z.string().min(1)
});

export type { AppConfig, LogLevel };

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = configSchema.parse(source);

  return {
    port: parsed.PORT,
    host: parsed.HOST,
    logLevel: parsed.LOG_LEVEL,
    databasePath: parsed.DATABASE_PATH,
    chromeExecutablePath: parsed.CHROME_EXECUTABLE_PATH,
    feishu: {
      appId: parsed.FEISHU_APP_ID,
      appSecret: parsed.FEISHU_APP_SECRET,
      verificationToken: parsed.FEISHU_BOT_VERIFICATION_TOKEN,
      encryptKey: parsed.FEISHU_BOT_ENCRYPT_KEY,
      replyBaseUrl: parsed.FEISHU_REPLY_BASE_URL,
      docFolderToken: parsed.FEISHU_DOC_FOLDER_TOKEN,
      wikiNodeToken: parsed.FEISHU_WIKI_NODE_TOKEN
    }
  };
}
