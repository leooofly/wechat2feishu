import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { createLogger } from "../src/services/logger.js";

describe("loadConfig", () => {
  it("parses required environment values", () => {
    const config = loadConfig({
      PORT: "3000",
      HOST: "0.0.0.0",
      LOG_LEVEL: "info",
      DATABASE_PATH: "./data/test.db",
      CHROME_EXECUTABLE_PATH: "/usr/bin/chromium",
      FEISHU_APP_ID: "app-id",
      FEISHU_APP_SECRET: "app-secret",
      FEISHU_BOT_VERIFICATION_TOKEN: "verify-token",
      FEISHU_BOT_ENCRYPT_KEY: "",
      FEISHU_REPLY_BASE_URL: "https://open.feishu.cn",
      FEISHU_DOC_FOLDER_TOKEN: "folder-token",
      FEISHU_WIKI_NODE_TOKEN: "wiki-token"
    });

    expect(config.port).toBe(3000);
    expect(config.chromeExecutablePath).toBe("/usr/bin/chromium");
    expect(config.feishu.docFolderToken).toBe("folder-token");
    expect(config.feishu.encryptKey).toBe("");
    expect(config.feishu.wikiNodeToken).toBe("wiki-token");
  });
});

describe("createLogger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not let caller meta overwrite reserved fields", () => {
    const infoSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const logger = createLogger();

    logger.info("real message", {
      level: "fake",
      message: "fake message",
      detail: "kept"
    });

    const [payload] = infoSpy.mock.calls[0] ?? [];

    expect(JSON.parse(String(payload))).toEqual({
      level: "info",
      message: "real message",
      detail: "kept"
    });
  });

  it("does not throw on circular metadata", () => {
    const infoSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const logger = createLogger();

    expect(() => logger.info("circular", circular)).not.toThrow();

    expect(infoSpy).toHaveBeenCalledOnce();
  });

  it("preserves repeated shared references in acyclic metadata", () => {
    const infoSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const shared = { value: "same-object" };
    const logger = createLogger();

    logger.info("shared", {
      first: shared,
      second: shared
    });

    const [payload] = infoSpy.mock.calls[0] ?? [];

    expect(JSON.parse(String(payload))).toEqual({
      first: { value: "same-object" },
      second: { value: "same-object" },
      level: "info",
      message: "shared"
    });
  });

  it("suppresses messages below the configured log level", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const config = loadConfig({
      PORT: "3000",
      HOST: "0.0.0.0",
      LOG_LEVEL: "warn",
      DATABASE_PATH: "./data/test.db",
      CHROME_EXECUTABLE_PATH: "/usr/bin/chromium",
      FEISHU_APP_ID: "app-id",
      FEISHU_APP_SECRET: "app-secret",
      FEISHU_BOT_VERIFICATION_TOKEN: "verify-token",
      FEISHU_BOT_ENCRYPT_KEY: "",
      FEISHU_REPLY_BASE_URL: "https://open.feishu.cn",
      FEISHU_DOC_FOLDER_TOKEN: "folder-token",
      FEISHU_WIKI_NODE_TOKEN: "wiki-token"
    });
    const logger = createLogger({ level: config.logLevel });

    logger.debug("hidden");
    logger.info("hidden");
    logger.warn("shown");

    expect(logSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledOnce();
    const [payload] = warnSpy.mock.calls[0] ?? [];

    expect(JSON.parse(String(payload))).toEqual({
      level: "warn",
      message: "shown"
    });
  });
});
