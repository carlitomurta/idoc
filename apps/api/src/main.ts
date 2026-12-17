import { createApp } from "./app";
async function bootstrap() {
  const app = await createApp();
  await app.listen(
    Number(process.env.PORT ?? 3001),
    process.env.VERCEL ? "0.0.0.0" : "127.0.0.1",
  );
}
void bootstrap();
