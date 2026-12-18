import type { IncomingMessage, ServerResponse } from "node:http";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { AppModule } from "./app.module";

export function createApp() {
  return NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ bodyLimit: 4_000_000, requestTimeout: 5000 }),
    { logger: false },
  );
}

async function initServer() {
  const app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app.getHttpServer();
}

let server: ReturnType<typeof initServer> | undefined;
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  server ??= initServer();
  (await server).emit("request", req, res);
}

if (!process.env.VERCEL && process.env.NODE_ENV !== "test") {
  void createApp().then((app) =>
    app.listen(Number(process.env.PORT ?? 3001), "127.0.0.1"),
  );
}
