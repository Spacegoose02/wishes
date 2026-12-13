import { describe, expect, it } from "vitest";
import { clientAddress, originFromHeaders } from "@/lib/origin";
import { proxySecretOk } from "@/lib/auth";
import { localBack } from "@/lib/next";

const h = (o: Record<string, string>) => new Headers(o);

describe("request origin", () => {
  it("ignores X-Forwarded-Host, which the browser can set through the proxy", () => {
    expect(originFromHeaders(h({ host: "wishes.example.com", "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" }))).toBe("https://wishes.example.com");
  });
  it("only allows http or https", () => {
    expect(originFromHeaders(h({ host: "wishes.example.com", "x-forwarded-proto": "javascript" }))).toBe("https://wishes.example.com");
    expect(originFromHeaders(h({ host: "localhost:3000" }))).toBe("http://localhost:3000");
  });
});

describe("client address for rate limits", () => {
  it("prefers X-Real-IP from the proxy", () => {
    expect(clientAddress(h({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.2.3.4, 203.0.113.9" }))).toBe("203.0.113.9");
  });
  it("uses the hop the proxy added, not the one the browser claimed", () => {
    expect(clientAddress(h({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientAddress(h({}))).toBe("local");
  });
});

describe("forward-auth proxy secret", () => {
  it("is not needed when none is set", () => {
    expect(proxySecretOk(null, undefined)).toBe(true);
  });
  it("must match when set", () => {
    expect(proxySecretOk(null, "s3cret")).toBe(false);
    expect(proxySecretOk("nope", "s3cret")).toBe(false);
    expect(proxySecretOk("s3cret", "s3cret")).toBe(true);
  });
});

describe("going back after a form", () => {
  it("stays on this site", () => {
    expect(localBack("/settings?tab=profiles", "/")).toBe("/settings?tab=profiles");
    expect(localBack("//evil.example/x", "/")).toBe("/");
    expect(localBack("/\\evil.example", "/")).toBe("/");
    expect(localBack("https://evil.example", "/")).toBe("/");
  });
});
