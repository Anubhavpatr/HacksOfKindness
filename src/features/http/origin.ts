// Next may canonicalize a loopback-bound server's request URL to localhost.
// The browser's Host is authoritative only for this tightly scoped alias case;
// forwarded headers and arbitrary hosts are never accepted as an origin override.
export function isCrossOriginWrite(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  const actual = new URL(request.url);
  if (origin === actual.origin) return false;
  try {
    const browser = new URL(origin);
    const loopback = (host: string) => host === "127.0.0.1" || host === "localhost";
    return !(origin === browser.origin && loopback(actual.hostname) && loopback(browser.hostname) &&
      browser.protocol === actual.protocol && browser.port === actual.port &&
      browser.host === request.headers.get("host"));
  } catch { return true; }
}
