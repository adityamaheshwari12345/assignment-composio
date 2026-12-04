import { lookup } from "node:dns/promises";
import net from "node:net";

/**
 * SSRF-guarded fetch for the setup-investigation probe.
 * - http/https only, default ports only
 * - every hostname (including each redirect hop) must resolve exclusively to public IPs
 * - redirects followed manually (max 5) so each hop is re-validated
 * - response body capped
 * Note: DNS is resolved for validation then fetched by hostname; a rebinding attacker could in theory
 * race this. Acceptable for an MVP that only probes provider developer portals; documented in README.
 */

export class UnsafeUrlError extends Error {}

function ipv4ToInt(ip: string) {
  return ip.split(".").reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}
const V4_BLOCKS: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(lower);
  }
  return true;
}

export function assertSafeUrlShape(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError(`Invalid URL: ${raw}`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UnsafeUrlError("Only http(s) URLs are allowed");
  if (url.username || url.password) throw new UnsafeUrlError("Credentials in URL are not allowed");
  if (url.port && url.port !== "80" && url.port !== "443") throw new UnsafeUrlError("Non-standard ports are not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal"))
    throw new UnsafeUrlError("Local hostnames are not allowed");
  if (net.isIP(host) && isPrivateIp(host)) throw new UnsafeUrlError("Private network addresses are not allowed");
  if (!net.isIP(host) && !host.includes(".")) throw new UnsafeUrlError("Single-label hostnames are not allowed");
  return url;
}

export async function assertPublicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return;
  const addrs = await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address)))
    throw new UnsafeUrlError(`Host ${host} resolves to a non-public address`);
}

export type ProbeResult = {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  redirects: string[];
  title: string | null;
  loginWall: boolean;
  hasPasswordField: boolean;
  textSample: string;
  /** Visible text characters in the HTML without running JavaScript (client-rendered shells are near zero). */
  textLength: number;
};

const LOGIN_HINTS = /(\/login|\/signin|\/sign-in|\/sign_in|\/session|accounts\.google\.com|\/auth\b|ServiceLogin|\/oauth\/authorize\?)/i;

export async function probeUrl(raw: string, opts: { maxBytes?: number; timeoutMs?: number } = {}): Promise<ProbeResult> {
  const maxBytes = opts.maxBytes ?? 300_000;
  let current = assertSafeUrlShape(raw);
  const redirects: string[] = [];
  for (let hop = 0; hop <= 5; hop++) {
    await assertPublicHost(current);
    const res = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      headers: { "user-agent": "OAuthNavigatorBot/0.1 (+public developer-portal probe)", accept: "text/html,*/*" },
    });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      const next = assertSafeUrlShape(new URL(loc, current).toString());
      redirects.push(next.toString());
      current = next;
      await res.body?.cancel();
      continue;
    }
    const reader = res.body?.getReader();
    let received = 0;
    const chunks: Uint8Array[] = [];
    while (reader) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      received += value.length;
      if (received > maxBytes) {
        await reader.cancel();
        break;
      }
    }
    const html = Buffer.concat(chunks).toString("utf8");
    const title = html.match(/<title[^>]*>([^<]{0,200})<\/title>/i)?.[1]?.trim() ?? null;
    const hasPasswordField = /<input[^>]+type=["']?password/i.test(html);
    const text = html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const finalUrl = current.toString();
    const loginWall =
      hasPasswordField ||
      redirects.some((r) => LOGIN_HINTS.test(r)) ||
      LOGIN_HINTS.test(new URL(finalUrl).pathname) ||
      /\b(sign in|log in)\b/i.test(title ?? "");
    return { requestedUrl: raw, finalUrl, status: res.status, redirects, title, loginWall, hasPasswordField, textSample: text.slice(0, 600), textLength: text.length };
  }
  throw new UnsafeUrlError("Too many redirects");
}
