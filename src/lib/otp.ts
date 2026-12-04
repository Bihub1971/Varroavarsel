export const OTP_LENGTH = 6;

/** Digits only, at most OTP_LENGTH (people paste "123 456" or the code with spaces around it). */
export function cleanCode(raw: string) {
  return raw.replace(/\D/g, "").slice(0, OTP_LENGTH);
}
