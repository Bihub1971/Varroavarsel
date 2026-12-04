import { describe, expect, it } from "vitest";
import { cleanCode, OTP_LENGTH } from "./otp";

describe("cleanCode", () => {
  it("keeps digits only and cuts at six", () => {
    expect(OTP_LENGTH).toBe(6);
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("12-34-56")).toBe("123456");
    expect(cleanCode("1234567")).toBe("123456");
    expect(cleanCode("abc")).toBe("");
  });
});
