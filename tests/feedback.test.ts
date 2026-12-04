// Feedback: RLS (insert own only, nobody reads through the API), the 5-per-24-hours limit, validation, and the
// notify-feedback Edge Function (sends only the caller's own unsent feedback, once).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { DB_URL, API_URL, ANON_KEY } from "./env";
import { admin, anon, createUser, deleteUser, type TestUser } from "./helpers";

describe("feedback table (direct, as the API roles)", () => {
  const db = new pg.Client({ connectionString: DB_URL });
  beforeAll(() => db.connect());
  afterAll(() => db.end());
  beforeEach(() => db.query("begin"));
  afterEach(() => db.query("rollback"));

  async function user() {
    const id = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
    return id;
  }
  async function as(role: "authenticated" | "anon", id?: string) {
    await db.query(`set local role ${role}`);
    if (id) await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role })]);
  }
  const insert = (userId: string, message = "Fint kart", category: string | null = null) =>
    db.query("insert into public.feedback (user_id, category, message) values ($1, $2, $3)", [userId, category, message]);
  async function expectFail(fn: () => Promise<unknown>, pattern: RegExp) {
    await db.query("savepoint f");
    try {
      await expect(fn()).rejects.toThrow(pattern);
    } finally {
      await db.query("rollback to savepoint f");
    }
  }

  it("a user can insert their own feedback, with or without a category", async () => {
    const a = await user();
    await as("authenticated", a);
    await insert(a, "Forslag: vis månedsfarger", "suggestion");
    await insert(a, "Uten kategori");
    await db.query("reset role");
    const { rows } = await db.query("select category, message, notified_at from public.feedback where user_id = $1 order by message", [a]);
    expect(rows).toEqual([
      { category: "suggestion", message: "Forslag: vis månedsfarger", notified_at: null },
      { category: null, message: "Uten kategori", notified_at: null },
    ]);
  });

  it("cannot insert feedback in another user's name", async () => {
    const a = await user();
    const b = await user();
    await as("authenticated", a);
    await expectFail(() => insert(b), /row-level security/);
  });

  it("nobody can read feedback through the API, not even their own", async () => {
    const a = await user();
    await insert(a);
    await as("authenticated", a);
    await expectFail(() => db.query("select * from public.feedback"), /permission denied/);
    await db.query("reset role");
    await as("anon");
    await expectFail(() => db.query("select * from public.feedback"), /permission denied/);
  });

  it("anonymous visitors cannot insert, users cannot update or delete", async () => {
    const a = await user();
    await insert(a);
    await as("anon");
    await expectFail(() => insert(a), /permission denied/);
    await db.query("reset role");
    await as("authenticated", a);
    await expectFail(() => db.query("update public.feedback set message = 'x'"), /permission denied/);
    await expectFail(() => db.query("delete from public.feedback"), /permission denied/);
  });

  it("clients cannot set created_at or notified_at", async () => {
    const a = await user();
    await as("authenticated", a);
    await expectFail(
      () => db.query("insert into public.feedback (user_id, message, notified_at) values ($1, 'x', now())", [a]),
      /permission denied/,
    );
    await expectFail(
      () => db.query("insert into public.feedback (user_id, message, created_at) values ($1, 'x', now() - interval '2 days')", [a]),
      /permission denied/,
    );
  });

  it("validates the message length and the category", async () => {
    const a = await user();
    await as("authenticated", a);
    await insert(a, "x".repeat(2000));
    await expectFail(() => insert(a, "x".repeat(2001)), /check constraint/);
    await expectFail(() => insert(a, "   "), /check constraint/);
    await expectFail(() => insert(a, "Hei", "spam"), /check constraint/);
  });

  it("at most 5 per user in 24 hours; other users and older feedback do not count", async () => {
    const a = await user();
    const b = await user();
    // Two from yesterday (set by postgres, as only the database sets created_at).
    await insert(a);
    await insert(a);
    await db.query("update public.feedback set created_at = now() - interval '25 hours' where user_id = $1", [a]);
    await as("authenticated", a);
    for (let i = 0; i < 5; i++) await insert(a, `Innspill ${i + 1}`);
    await db.query("savepoint f");
    const err = await insert(a, "nummer 6").catch((e) => e);
    await db.query("rollback to savepoint f");
    expect(err).toMatchObject({ hint: "feedback_rate_limit" });
    await db.query("reset role");
    await as("authenticated", b);
    await insert(b, "Annen bruker");
    await db.query("reset role");
    // Once one is older than 24 hours, a new one is accepted.
    await db.query(
      "update public.feedback set created_at = now() - interval '24 hours 1 minute' where id = (select id from public.feedback where user_id = $1 and message = 'Innspill 1')",
      [a],
    );
    await as("authenticated", a);
    await insert(a, "nummer 6, dagen etter");
  });

  it("is deleted with the account", async () => {
    const a = await user();
    await insert(a);
    await db.query("delete from auth.users where id = $1", [a]);
    expect((await db.query("select count(*)::int as n from public.feedback where user_id = $1", [a])).rows[0].n).toBe(0);
  });
});

describe("Edge Function notify-feedback (local Mailpit)", () => {
  const url = `${API_URL}/functions/v1/notify-feedback`;
  const call = (token: string | null) =>
    fetch(url, {
      method: "POST",
      headers: { apikey: ANON_KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: "{}",
    });
  const token = async (u: TestUser) => (await u.client.auth.getSession()).data.session!.access_token;
  let a: TestUser;
  let b: TestUser;
  beforeAll(async () => {
    a = await createUser();
    b = await createUser();
  });
  afterAll(async () => {
    await deleteUser(a);
    await deleteUser(b);
  });

  async function mailpit(marker: string) {
    for (let i = 0; i < 20; i++) {
      const list = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`"${marker}"`)}`)).json();
      if (list.messages?.length) return list.messages as { ID: string; Subject: string; To: { Address: string }[]; ReplyTo: { Address: string }[] }[];
      await new Promise((r) => setTimeout(r, 250));
    }
    return [];
  }

  it("rejects callers without a valid login", async () => {
    expect((await call(null)).status).toBe(401);
    expect((await call("not-a-token")).status).toBe(401);
  });

  it("anon key alone cannot insert feedback through the API", async () => {
    const { error } = await anon().from("feedback").insert({ user_id: a.id, message: "x" });
    expect(error).not.toBeNull();
  });

  it("e-mails only the caller's own unsent feedback, once, without the address in the subject", async () => {
    const marker = `marker-${randomUUID()}`;
    const other = `other-${randomUUID()}`;
    expect((await a.client.from("feedback").insert({ user_id: a.id, category: "bug", message: `Feil i kartet ${marker}` })).error).toBeNull();
    expect((await b.client.from("feedback").insert({ user_id: b.id, message: `Fra B ${other}` })).error).toBeNull();

    const res = await call(await token(a));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ transport: "mailpit", pending: 1, sent: 1, failed: 0 });

    const msgs = await mailpit(marker);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].Subject).toBe("Nytt innspill til Varroavarsel: Feil");
    expect(msgs[0].Subject).not.toContain(a.email);
    expect(msgs[0].To.map((x) => x.Address)).toEqual(["kontakt@varroavarsel.org"]);
    expect(msgs[0].ReplyTo.map((x) => x.Address)).toEqual([a.email]);

    // B's feedback was not sent by A's call; A's is marked and not sent again.
    expect(await mailpit(other)).toEqual([]);
    const { data } = await admin.from("feedback").select("user_id, notified_at").in("user_id", [a.id, b.id]);
    expect(data!.find((r) => r.user_id === a.id)!.notified_at).not.toBeNull();
    expect(data!.find((r) => r.user_id === b.id)!.notified_at).toBeNull();
    expect(await (await call(await token(a))).json()).toMatchObject({ pending: 0, sent: 0 });
  });
});
