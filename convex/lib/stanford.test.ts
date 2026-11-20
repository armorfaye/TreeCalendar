import { describe, expect, test } from "vitest";
import { allowedRedirect } from "../auth";
import { NotStanfordError, normalizeSunetId, stanfordEmail, stanfordProfile } from "./stanford";

const good = { sub: "1234567890", email: "JDoe@Stanford.edu", email_verified: true, hd: "stanford.edu", name: "Jane Doe", picture: "https://lh3.googleusercontent.com/a/x" };

describe("stanfordProfile", () => {
  test("accepts a verified stanford.edu Workspace account and derives the SUNet ID", () => {
    expect(stanfordProfile(good)).toEqual({ id: "1234567890", email: "jdoe@stanford.edu", sunetId: "jdoe", name: "Jane Doe", image: "https://lh3.googleusercontent.com/a/x" });
  });

  test.each([
    ["personal Gmail", { ...good, email: "jdoe@gmail.com", hd: undefined }],
    ["stanford address without the Workspace hd claim", { ...good, hd: undefined }],
    ["another Workspace domain", { ...good, hd: "berkeley.edu", email: "jdoe@berkeley.edu" }],
    ["alumni subdomain", { ...good, email: "jdoe@alumni.stanford.edu" }],
    ["lookalike domain", { ...good, email: "jdoe@stanford.edu.evil.com" }],
    ["unverified email", { ...good, email_verified: false }],
    ["missing subject", { ...good, sub: "" }],
  ])("rejects %s", (_, profile) => {
    expect(() => stanfordProfile(profile)).toThrow(NotStanfordError);
  });

  test("drops non-https pictures", () => {
    expect(stanfordProfile({ ...good, picture: "http://example.com/x.png" }).image).toBeUndefined();
  });
});

describe("helpers", () => {
  test("stanfordEmail only allows the bare stanford.edu domain", () => {
    expect(stanfordEmail(" a.b@stanford.edu ")).toBe("a.b@stanford.edu");
    expect(stanfordEmail("a@cs.stanford.edu")).toBeNull();
    expect(stanfordEmail(42)).toBeNull();
  });

  test("normalizeSunetId accepts bare IDs and full addresses", () => {
    expect(normalizeSunetId(" JDoe ")).toBe("jdoe");
    expect(normalizeSunetId("jdoe@stanford.edu")).toBe("jdoe");
    expect(normalizeSunetId("jdoe@gmail.com")).toBeNull();
    expect(normalizeSunetId("")).toBeNull();
  });
});

describe("allowedRedirect", () => {
  const site = "https://treecalendar.example";
  test("allows the app scheme, the site, and relative paths", () => {
    expect(allowedRedirect("treecalendar://auth", site)).toBe("treecalendar://auth");
    expect(allowedRedirect("/feed", site)).toBe(`${site}/feed`);
    expect(allowedRedirect(`${site}/x?y=1`, site)).toBe(`${site}/x?y=1`);
    expect(allowedRedirect("exp://192.168.1.2:8081/--/auth", site, "exp://")).toBe("exp://192.168.1.2:8081/--/auth");
  });

  test("rejects other origins and prefix tricks", () => {
    expect(() => allowedRedirect("https://evil.example/", site)).toThrow();
    expect(() => allowedRedirect(`${site}.evil.example/`, site)).toThrow();
    expect(() => allowedRedirect("exp://x", site)).toThrow();
  });
});
