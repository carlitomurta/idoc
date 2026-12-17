import "reflect-metadata";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Module,
  Post,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { metric } from "./store";
const codes = new Set([
  "unreadable",
  "protected",
  "resources",
  "unsafe",
  "ocr",
  "export",
  "format",
]);
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
@Controller("api")
class Metrics {
  @Get("count")
  @Header("Cache-Control", "no-store")
  async count() {
    return { count: await metric() };
  }
  @Post("events")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async event(
    @Headers("origin") origin: string,
    @Headers("content-type") type: string,
    @Body() body: unknown,
  ) {
    const allowed =
      process.env.WEB_ORIGIN ??
      (process.env.VERCEL ? undefined : "http://localhost:3000");
    if (!allowed || origin !== allowed) throw new ForbiddenException();
    if (type?.split(";")[0].trim() !== "application/json")
      throw new UnsupportedMediaTypeException();
    if (body && typeof body === "object" && Object.keys(body).length === 1) {
      if ("id" in body && typeof body.id === "string" && uuid.test(body.id))
        return { count: await metric({ id: body.id }) };
      if (
        "code" in body &&
        typeof body.code === "string" &&
        codes.has(body.code)
      ) {
        await metric({ code: body.code });
        return { ok: true };
      }
    }
    throw new BadRequestException();
  }
}
@Module({ controllers: [Metrics] })
class AppModule {}
export function createApp() {
  return NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ bodyLimit: 4_000_000, requestTimeout: 5000 }),
    { logger: false },
  );
}
