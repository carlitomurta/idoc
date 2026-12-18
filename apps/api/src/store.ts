import { Redis } from "@upstash/redis";
import { randomUUID } from "node:crypto";
import { HttpException, ServiceUnavailableException } from "@nestjs/common";

const limit = `
local n=redis.call('INCR',KEYS[1])
if n==1 then redis.call('EXPIRE',KEYS[1],60) end
if n>120 then return -1 end
`;
export const countScript =
  limit +
  `
if redis.call('SET',KEYS[2],1,'NX','EX',86400) then
  return redis.call('INCR',KEYS[3])
end
return tonumber(redis.call('GET',KEYS[3]) or '0')`;

// Each event expires independently, even when writes stop.
export const logScript =
  limit +
  `
redis.call('SET',KEYS[2],ARGV[1],'EX',2592000)
redis.call('LPUSH',KEYS[3],KEYS[2])
redis.call('EXPIRE',KEYS[3],2592000)
if redis.call('LLEN',KEYS[3])>1000 then
  redis.call('DEL',redis.call('RPOP',KEYS[3]))
end
return 1`;

export type Event = { id: string } | { code: string };
export async function metric(event?: Event) {
  const env = process.env;
  // Keep each token paired with its own REST endpoint.
  const [url, token] =
    [
      [env.IDOC_KV_REST_API_URL, env.IDOC_KV_REST_API_TOKEN],
      [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
      [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
    ].find(([url, token]) => url || token) ?? [];
  if (!url || !token) throw new ServiceUnavailableException();
  const prefix = "idoc:" + (process.env.VERCEL_ENV || "development") + ":";
  const rate = prefix + "writes";
  const count = prefix + "count";
  let result: unknown;
  try {
    const db = new Redis({
      url,
      token,
      signal: AbortSignal.timeout(2000),
      retry: false,
      enableAutoPipelining: false,
    });
    if (!event) result = (await db.get(count)) ?? 0;
    else if ("id" in event)
      result = await db.eval(
        countScript,
        [rate, prefix + "op:" + event.id, count],
        [],
      );
    else
      result = await db.eval(
        logScript,
        [rate, prefix + "error:" + randomUUID(), prefix + "logs"],
        [JSON.stringify({ code: event.code, at: Date.now() })],
      );
  } catch {
    throw new ServiceUnavailableException();
  }
  if (result === -1) throw new HttpException("Rate limit", 429);
  if (typeof result !== "number" || !Number.isSafeInteger(result) || result < 0)
    throw new ServiceUnavailableException();
  return result;
}
