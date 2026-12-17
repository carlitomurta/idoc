export async function forwardMetric(
  request: Request,
  endpoint: "count" | "events",
) {
  // Service bindings exist only at runtime. Standalone pnpm dev uses local Nest.
  const base =
    process.env.IDOC_INTERNAL_API_URL ??
    (!process.env.VERCEL &&
      (process.env.IDOC_API_URL || "http://127.0.0.1:3001"));
  const error = (status: number) =>
    Response.json(
      { statusCode: status },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  if (!base) return error(503);
  const limit = 4_000_000;
  if (Number(request.headers.get("content-length")) > limit) return error(413);
  const headers = new Headers();
  for (const key of ["origin", "content-type"]) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  try {
    // Send a bounded, fixed-length body. The local Vercel binding rejects chunked requests.
    let body: Blob | undefined;
    if (request.body) {
      const reader = request.body.getReader();
      const chunks: BlobPart[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          return error(413);
        }
        chunks.push(value);
      }
      body = new Blob(chunks);
    }
    const response = await fetch(new URL(`api/${endpoint}`, base), {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(4500)]),
    });
    if (!response.ok) return error(response.status);
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return error(503);
  }
}
