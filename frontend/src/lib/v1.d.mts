export function v1Headers(incoming: Headers): Headers;
export function passV1(
  req: { method: string; nextUrl: { pathname: string; search: string }; headers: Headers; body: BodyInit | null },
  apiUrl: string,
  fetchImpl?: typeof fetch,
): Promise<Response>;
