import { describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("buildServer", () => {
  it("serves a health endpoint", async () => {
    const app = buildServer();
    const response = await app.inject({
      method: "GET",
      url: "/healthz"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });
});
