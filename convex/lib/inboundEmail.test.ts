import { describe, expect, test } from "vitest";
import forward from "../../fixtures/email/postmark-forward.json";
import list from "../../fixtures/email/list-announcement.json";
import { emailAsHtml, failedAuthentication, isInboxToken, listAddresses, listPage, localPartAt, newInboxToken, parseInbound } from "./inboundEmail";

const NOW = Date.parse("2026-11-20T09:00:00-08:00");

describe("parseInbound", () => {
  test("reads Postmark's inbound JSON", () => {
    const email = parseInbound(forward, NOW)!;
    expect(email.recipients).toContain("cal-abcdefghjkmn@in.example.test");
    expect(email.from).toBe("student@stanford.edu");
    expect(email.subject).toBe("Fwd: Winter Showcase next Friday!");
    expect(email.sentAt).toBe(Date.parse("2026-11-20T08:30:00-08:00"));
    expect(email.headers["received-spf"]).toMatch(/^pass/);
    expect(localPartAt(email, "in.example.test")).toEqual(["cal-abcdefghjkmn"]);
  });

  test("reads the generic relay shape and the list's addresses", () => {
    const email = parseInbound(list, NOW)!;
    expect(localPartAt(email, "IN.example.test")).toEqual(["events"]);
    expect(listAddresses(email)).toContain("dance-collective@lists.stanford.edu");
    expect(failedAuthentication(email)).toBe(false);
  });

  test("a Date header far from now falls back to when we received it", () => {
    expect(parseInbound({ ...list, date: "Mon, 1 Jan 2018 00:00:00 +0000" }, NOW)!.sentAt).toBe(NOW);
  });

  test("drops mail with no recipient or no body", () => {
    expect(parseInbound({ ...list, to: "" }, NOW)).toBeNull();
    expect(parseInbound({ ...list, text: " ", html: "" }, NOW)).toBeNull();
    expect(parseInbound("nope", NOW)).toBeNull();
  });

  test("plus addressing still finds the inbox", () => {
    expect(localPartAt({ recipients: ["cal-abcdefghjkmn+club@in.example.test", "someone@else.test"] }, "in.example.test")).toEqual(["cal-abcdefghjkmn"]);
  });
});

test("SPF and DMARC failures are flagged", () => {
  expect(failedAuthentication({ headers: { "received-spf": "fail (not authorized)" } })).toBe(true);
  expect(failedAuthentication({ headers: { "authentication-results": "mx; spf=pass; dmarc=fail" } })).toBe(true);
  expect(failedAuthentication({ headers: {} })).toBe(false);
});

test("plain text becomes escaped paragraphs with links the extractor can see", () => {
  const html = emailAsHtml({ subject: "<b>Hi</b>", from: "a@b.test", sentAt: NOW, text: "Line <one>\n\nSee https://example.org/x", html: "" });
  expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
  expect(html).toContain("<p>Line &lt;one&gt;</p>");
  expect(html).toContain('<a href="https://example.org/x">');
});

test("forwarding tokens look right and list pages point at Mailman", () => {
  const token = newInboxToken();
  expect(isInboxToken(token)).toBe(true);
  expect(isInboxToken("events")).toBe(false);
  expect(newInboxToken()).not.toBe(token);
  expect(listPage("Dance-Collective@lists.stanford.edu")).toBe("https://mailman.stanford.edu/mailman/listinfo/dance-collective");
  expect(listPage("news@example.org")).toBe("mailto:news@example.org");
});
