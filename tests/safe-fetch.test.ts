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
