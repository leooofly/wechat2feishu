import Fastify from "fastify";

export function buildServer() {
  const app = Fastify();

  app.get("/healthz", async () => ({
    ok: true
  }));

  return app;
}
