import {
  feishuApiRequest,
  type FeishuApiConfig
} from "./feishu-api.js";

type FeishuReplyConfig = FeishuApiConfig;

export async function replyToFeishuMessage(
  text: string,
  chatId: string,
  config: FeishuReplyConfig
): Promise<void> {
  await feishuApiRequest(
    config,
    "/open-apis/im/v1/messages?receive_id_type=chat_id",
    {
      method: "POST",
      body: JSON.stringify({
        receive_id: chatId,
        msg_type: "text",
        content: JSON.stringify({ text })
      })
    }
  );
}
