import { describe, expect, it } from "vitest";
import { assertSafeUrlShape, isPrivateIp, UnsafeUrlError } from "@/lib/security/safe-fetch";

describe("URL safety", () => {
  it.each(["http://localhost:3000", "http://127.0.0.1", "http://10.0.0.5", "http://192.168.1.1", "http://169.254.169.254/latest", "http://[::1]/", "file:///etc/passwd", "ftp://x.com", "https://user:pw@x.com", "https://x.com:8443", "http://intranet", "http://printer.local"])(
    "blocks %s",
    (u) => expect(() => assertSafeUrlShape(u)).toThrow(UnsafeUrlError),
  );
  it.each(["https://developers.notion.com/docs", "http://api.slack.com/apps"])("allows %s", (u) => {
    expect(() => assertSafeUrlShape(u)).not.toThrow();
  });
  it("classifies private ranges", () => {
    expect(isPrivateIp("172.16.4.1")).toBe(true);
    expect(isPrivateIp("100.64.0.1")).toBe(true);
    expect(isPrivateIp("::ffff:10.0.0.1")).toBe(true);
    expect(isPrivateIp("fd00::1")).toBe(true);
    expect(isPrivateIp("140.82.112.3")).toBe(false);
  });
});

import { Agent, MockAgent } from "undici";
import { probeUrl, safeLookup } from "@/lib/security/safe-fetch";

describe("SSRF hardening", () => {
  it("blocks IPv4-mapped IPv6 in the hex form WHATWG URL normalises to", () => {
    expect(new URL("http://[::ffff:127.0.0.1]/").hostname).toBe("[::ffff:7f00:1]");
    expect(() => assertSafeUrlShape("http://[::ffff:127.0.0.1]/")).toThrow(UnsafeUrlError);
    expect(() => assertSafeUrlShape("http://[::ffff:a9fe:a9fe]/latest")).toThrow(UnsafeUrlError); // 169.254.169.254
    expect(isPrivateIp("64:ff9b::a00:1")).toBe(true);
    expect(isPrivateIp("2606:4700::6810:84e5")).toBe(false);
  });

  it("validates the address at connect time (DNS rebinding: first answer public, second private)", async () => {
    const rebinding = new Agent({
      connect: { lookup: safeLookup((_h, cb) => cb(null, [{ address: "127.0.0.1", family: 4 }])) as never },
    });
    await expect(
      probeUrl("https://rebind.example.com/", { dispatcher: rebinding, checkHost: async () => {} /* pre-check saw a public IP */ }),
    ).rejects.toThrow(/non-public address/);
  });

  it("re-validates every redirect hop and refuses a redirect into a private network", async () => {
    const mock = new MockAgent();
    mock.disableNetConnect();
    mock.get("https://portal.example.com").intercept({ path: "/start" }).reply(302, "", { headers: { location: "http://169.254.169.254/latest/meta-data" } });
    await expect(probeUrl("https://portal.example.com/start", { dispatcher: mock, checkHost: async () => {} })).rejects.toThrow(/Private network/);
  });

  it("refuses redirects that switch to a non-standard port or credentials", async () => {
    const mock = new MockAgent();
    mock.disableNetConnect();
    mock.get("https://portal.example.com").intercept({ path: "/a" }).reply(301, "", { headers: { location: "https://portal.example.com:8443/x" } });
    await expect(probeUrl("https://portal.example.com/a", { dispatcher: mock, checkHost: async () => {} })).rejects.toThrow(/Non-standard ports/);
  });

  it("follows a safe redirect chain and reports the final page", async () => {
    const mock = new MockAgent();
    mock.disableNetConnect();
    const pool = mock.get("https://portal.example.com");
    pool.intercept({ path: "/apps" }).reply(302, "", { headers: { location: "/login?next=/apps" } });
    pool.intercept({ path: "/login?next=/apps" }).reply(200, "<title>Sign in</title><input type=password>", { headers: { "content-type": "text/html" } });
    const r = await probeUrl("https://portal.example.com/apps", { dispatcher: mock, checkHost: async () => {} });
    expect(r.redirects).toHaveLength(1);
    expect(r.loginWall).toBe(true);
  });
});
