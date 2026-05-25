import { describe, expect, it, vi } from "vitest";
import { handleIncomingFeishuMessage } from "../src/index.js";

describe("handleIncomingFeishuMessage", () => {
  it("acknowledges accepted links before archive completion and then replies with the result", async () => {
    const reply = vi.fn(async () => undefined);
    const archiveLink = vi.fn(async () => ({
      status: "success" as const,
      docUrl: "https://my.feishu.cn/wiki/demo"
    }));

    await handleIncomingFeishuMessage(
      {
        content: JSON.stringify({
          text: "https://mp.weixin.qq.com/s/abc123"
        }),
        chatId: "chat-1",
        requestedBy: "ou_123"
      },
      {
        archiveLink,
        reply
      }
    );

    expect(reply).toHaveBeenNthCalledWith(
      1,
      "Received. Archiving to Feishu wiki now...",
      "chat-1"
    );
    expect(archiveLink).toHaveBeenCalledWith(
      "https://mp.weixin.qq.com/s/abc123",
      "ou_123"
    );
    expect(reply).toHaveBeenNthCalledWith(
      2,
      "Archive complete: https://my.feishu.cn/wiki/demo",
      "chat-1"
    );
  });

  it("ignores messages without a supported article url", async () => {
    const reply = vi.fn(async () => undefined);
    const archiveLink = vi.fn();

    await handleIncomingFeishuMessage(
      {
        content: JSON.stringify({
          text: "hello there"
        }),
        chatId: "chat-1",
        requestedBy: "ou_123"
      },
      {
        archiveLink,
        reply
      }
    );

    expect(reply).not.toHaveBeenCalled();
    expect(archiveLink).not.toHaveBeenCalled();
  });
});
