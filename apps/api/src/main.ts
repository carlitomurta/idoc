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

async function bootstrap() {
  const app = await createApp();
  await app.listen(
    Number(process.env.PORT ?? 3001),
    process.env.VERCEL ? "0.0.0.0" : "127.0.0.1",
  );
}
if (process.env.NODE_ENV !== "test") void bootstrap();
