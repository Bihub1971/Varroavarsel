import { describe, expect, it } from "vitest";
import { buildMessage } from "./smtp.ts";

const decode = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

describe("buildMessage", () => {
  const msg = buildMessage(
    { from: "noreply@varroavarsel.org", fromName: "Varroavarsel", to: "a@b.test", subject: "Nøkkelen må fornyes", text: "Hei, æøå.\nLinje 2" },
    new Date("2027-03-01T07:00:00Z"),
    "id-1",
  );
  const [head, body] = msg.split("\r\n\r\n");

  it("has the required headers with CRLF line endings and encoded UTF-8 subject", () => {
    expect(head.split("\r\n")).toEqual([
      "From: =?UTF-8?B?VmFycm9hdmFyc2Vs?= <noreply@varroavarsel.org>",
      "To: <a@b.test>",
      `Subject: =?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode("Nøkkelen må fornyes")))}?=`,
      "Date: Mon, 01 Mar 2027 07:00:00 +0000",
      "Message-ID: <id-1@varroavarsel.org>",
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: base64",
    ]);
  });

  it("base64-encodes the body in lines of at most 76 characters", () => {
    const lines = body.split("\r\n").filter(Boolean);
    expect(lines.every((l) => l.length <= 76)).toBe(true);
    expect(decode(lines.join(""))).toBe("Hei, æøå.\nLinje 2");
  });
});
