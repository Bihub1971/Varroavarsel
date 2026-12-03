// Minimal SMTP client for a single plain-text alert e-mail, using Deno's own sockets.
// Production: Brevo SMTP relay on port 465 with implicit TLS (Edge Functions block ports 25 and 587).
// Local: Mailpit on plain TCP. Only buildMessage is environment-independent (and unit tested).

export type Mail = { from: string; fromName: string; to: string; subject: string; text: string };

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

/** RFC 5322 message with UTF-8 subject/body (base64), CRLF line endings. */
export function buildMessage(m: Mail, date = new Date(), id = crypto.randomUUID()): string {
  const domain = m.from.split("@")[1] ?? "localhost";
  const body = b64(m.text).replace(/.{1,76}/g, "$&\r\n");
  return [
    `From: =?UTF-8?B?${b64(m.fromName)}?= <${m.from}>`,
    `To: <${m.to}>`,
    `Subject: =?UTF-8?B?${b64(m.subject)}?=`,
    `Date: ${date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${id}@${domain}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
}

type Conn = Deno.Conn | Deno.TlsConn;

class Session {
  private buf = "";
  private dec = new TextDecoder();
  private enc = new TextEncoder();
  constructor(private conn: Conn) {}

  /** Reads one (possibly multi-line) reply and checks its code. */
  async expect(...codes: number[]): Promise<string> {
    const lines: string[] = [];
    for (;;) {
      let nl: number;
      while ((nl = this.buf.indexOf("\r\n")) === -1) {
        const chunk = new Uint8Array(4096);
        const n = await this.conn.read(chunk);
        if (n === null) throw new Error("smtp connection closed");
        this.buf += this.dec.decode(chunk.subarray(0, n), { stream: true });
      }
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + 2);
      lines.push(line);
      if (line.length < 4 || line[3] !== "-") break; // last line of the reply
    }
    const code = Number(lines.at(-1)!.slice(0, 3));
    // Never include what we sent (credentials) in errors, only the server's reply code and text.
    if (!codes.includes(code)) throw new Error(`smtp ${code}: ${lines.at(-1)!.slice(4, 200)}`);
    return lines.join("\n");
  }

  async send(line: string) {
    await this.conn.write(this.enc.encode(line + "\r\n"));
  }
}

export async function sendMail(
  opts: { host: string; port: number; tls: boolean; user?: string; pass?: string; timeoutMs?: number },
  m: Mail,
) {
  const conn: Conn = opts.tls
    ? await Deno.connectTls({ hostname: opts.host, port: opts.port })
    : await Deno.connect({ hostname: opts.host, port: opts.port });
  const timer = setTimeout(() => conn.close(), opts.timeoutMs ?? 20_000);
  try {
    const s = new Session(conn);
    await s.expect(220);
    await s.send(`EHLO ${m.from.split("@")[1] ?? "localhost"}`);
    await s.expect(250);
    if (opts.user && opts.pass) {
      await s.send(`AUTH PLAIN ${b64(`\0${opts.user}\0${opts.pass}`)}`);
      await s.expect(235);
    }
    await s.send(`MAIL FROM:<${m.from}>`);
    await s.expect(250);
    await s.send(`RCPT TO:<${m.to}>`);
    await s.expect(250, 251);
    await s.send("DATA");
    await s.expect(354);
    // Dot-stuffing is not needed: the body is base64 and headers never start with ".".
    await s.send(buildMessage(m) + "\r\n.");
    await s.expect(250);
    await s.send("QUIT");
    await s.expect(221).catch(() => {});
  } finally {
    clearTimeout(timer);
    try {
      conn.close();
    } catch {
      // already closed
    }
  }
}
