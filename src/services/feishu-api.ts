type FeishuApiConfig = {
  appId: string;
  appSecret: string;
  baseUrl: string;
};

type TokenCacheEntry = {
  token: string;
  expiresAt: number;
};

const tokenCache = new Map<string, TokenCacheEntry>();

function buildCacheKey(config: FeishuApiConfig): string {
  return `${config.baseUrl}|${config.appId}`;
}

async function parseFeishuJsonResponse<T>(response: Response): Promise<T> {
  const json = (await response.json()) as { code?: number; msg?: string; data?: T };

  if (!response.ok || json.code !== 0 || !json.data) {
    throw new Error(
      `Feishu API request failed: ${response.status} ${json.msg ?? "unknown error"}`
    );
  }

  return json.data;
}

export async function getTenantAccessToken(
  config: FeishuApiConfig
): Promise<string> {
  const cacheKey = buildCacheKey(config);
  const cached = tokenCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const response = await fetch(
    `${config.baseUrl}/open-apis/auth/v3/tenant_access_token/internal`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({
        app_id: config.appId,
        app_secret: config.appSecret
      })
    }
  );

  const json = (await response.json()) as {
    code?: number;
    msg?: string;
    tenant_access_token?: string;
    expire?: number;
  };

  if (!response.ok || json.code !== 0 || !json.tenant_access_token) {
    throw new Error(
      `Feishu token request failed: ${response.status} ${json.msg ?? "unknown error"}`
    );
  }

  tokenCache.set(cacheKey, {
    token: json.tenant_access_token,
    expiresAt: Date.now() + (json.expire ?? 7200) * 1000
  });

  return json.tenant_access_token;
}

export async function feishuApiRequest<T>(
  config: FeishuApiConfig,
  path: string,
  init: RequestInit
): Promise<T> {
  const token = await getTenantAccessToken(config);
  const response = await fetch(`${config.baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
      ...(init.headers ?? {})
    }
  });

  return parseFeishuJsonResponse<T>(response);
}

export type { FeishuApiConfig };
