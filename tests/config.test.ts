import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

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
      FEISHU_BOT_ENCRYPT_KEY: "encrypt-key",
      FEISHU_REPLY_BASE_URL: "https://open.feishu.cn",
      FEISHU_DOC_FOLDER_TOKEN: "folder-token"
    });

    expect(config.port).toBe(3000);
    expect(config.chromeExecutablePath).toBe("/usr/bin/chromium");
    expect(config.feishu.docFolderToken).toBe("folder-token");
  });
});
