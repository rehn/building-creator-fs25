import { upstreamUrl, responseHeaders } from "./proxy.mjs";

// /api/v1 (the token API) is the Go API's, with the model files it keeps (see backend/internal/api/models.go). Other programs can use the API's
// own port or this app's address: this is what the app's address sends on, the token and what is asked for and nothing of the browser's.

/** Headers to send to the Go API for /api/v1. */
export function v1Headers(incoming) {
  const out = new Headers();
  for (const k of ["authorization", "accept", "if-none-match", "content-type", "content-length", "user-agent", "x-forwarded-for"]) {
    const v = incoming.get(k);
    if (v !== null) out.set(k, v);
  }
  return out;
}

/**
 * Passes a /api/v1 request on to the Go API and its answer back unchanged. Only POST and PUT carry a body (streamed, not buffered: a model upload is tens of MB);
 * DELETE has none. `fetchImpl` is for the tests.
 */
export async function passV1(req, apiUrl, fetchImpl = fetch) {
  const target = upstreamUrl(apiUrl, req.nextUrl.pathname, req.nextUrl.search);
  if (!target) return Response.json({ error: "not_found", message: "Not found." }, { status: 404 });
  try {
    const hasBody = req.method === "POST" || req.method === "PUT";
    const res = await fetchImpl(target, {
      method: req.method,
      headers: v1Headers(req.headers),
      body: hasBody ? req.body : undefined,
      ...(hasBody ? { duplex: "half" } : {}),
      redirect: "manual",
      cache: "no-store",
    });
    return new Response(res.status === 204 || res.status === 304 ? null : res.body, { status: res.status, headers: responseHeaders(res.headers) });
  } catch {
    return Response.json({ error: "api_unavailable", message: "The server isn't answering. Try again in a moment." }, { status: 502, headers: { "access-control-allow-origin": "*" } });
  }
}
