// All strings in a language file, with their path (functions are called with sample arguments). For tests
// and scripts/export-danish-texts.mjs.
export function texts(v: unknown, path = "", out: { path: string; text: string }[] = []): { path: string; text: string }[] {
  if (typeof v === "string") out.push({ path, text: v });
  else if (typeof v === "function") {
    const f = v as (...a: unknown[]) => unknown;
    for (const arg of [1, "x"]) {
      try {
        const r = f(...Array.from({ length: Math.max(f.length, 1) }, () => arg));
        if (typeof r === "string") out.push({ path: `${path}()`, text: r });
      } catch {
        // needs other arguments
      }
    }
  } else if (Array.isArray(v)) v.forEach((x, i) => texts(x, `${path}[${i}]`, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) texts(x, path ? `${path}.${k}` : k, out);
  return out;
}
