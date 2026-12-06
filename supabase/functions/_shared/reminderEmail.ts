// Reminder e-mail in Norwegian (bokmål) or Danish, by the user's language (user_metadata.lang).
// Pure function so it can be tested; used by send-reminders. The Danish text is part of the proofreading list
// (scripts/export-danish-texts.mjs). No treatment advice in either language (src/i18n/wording.test.ts).

export type DueReminder = {
  apiary_id: string;
  apiary_name: string | null;
  kind?: "after_treatment" | "monthly"; // default after_treatment
  treatment_ended: string | null; // YYYY-MM-DD; null for monthly
  due_on: string;
};

export type ReminderEmail = { subject: string; text: string; html: string; unsubscribeUrl: string };

export type ReminderLang = "nb" | "da";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const TEXT = {
  nb: {
    locale: "nb-NO",
    apiary: (n: number) => `Bigård ${n}`,
    monthly: (name: string, m: string) => `${name}: månedens telling (${m}).`,
    ended: (name: string, d: string, weeks: number) => `${name}: behandlingen ble avsluttet ${d} (${weeks} uker siden).`,
    subjectOne: (name: string) => `Tid for ny varroatelling: ${name}`,
    subject: "Tid for ny varroatelling",
    introMonthly:
      "Det er tid for månedens varroatelling. Jevnlige tellinger gjør det lettere å følge middtrykket gjennom " +
      "sesongen og å oppdage reinvasjon fra nabobigårder eller ville bifolk.",
    intro:
      "Det er tid for å telle naturlig nedfall igjen. Stiger nedfallet etter behandlingen, kan midd komme inn fra " +
      "nabobigårder eller ville bifolk.",
    whyAfter: "Du får denne påminnelsen hver 3. uke etter avsluttet behandling, ut oktober.",
    whyMonthly:
      "For behandlingsfrie bigårder får du en påminnelse den 1. i hver måned fra mai til oktober, hvis du ikke har " +
      "talt de siste 14 dagene.",
    stop: "Vil du ikke ha flere påminnelser? Meld deg av her:",
    hello: "Hei!",
    report: "Meld inn telling",
    reportFor: (name: string) => `Meld inn telling for ${name}`,
    unsubscribe: "Meld meg av",
    bye: "Hilsen Varroavarsel",
  },
  da: {
    locale: "da-DK",
    apiary: (n: number) => `Bigård ${n}`,
    monthly: (name: string, m: string) => `${name}: månedens tælling (${m}).`,
    ended: (name: string, d: string, weeks: number) => `${name}: behandlingen blev afsluttet ${d} (for ${weeks} uger siden).`,
    subjectOne: (name: string) => `Tid til en ny varroatælling: ${name}`,
    subject: "Tid til en ny varroatælling",
    introMonthly:
      "Det er tid til månedens varroatælling. Jævnlige tællinger gør det lettere at følge varroatrykket gennem " +
      "sæsonen og at opdage reinvasion fra nabobigårde eller vilde bifamilier.",
    intro:
      "Det er tid til at tælle naturligt nedfald igen. Stiger nedfaldet efter behandlingen, kan der komme mider ind " +
      "fra nabobigårde eller vilde bifamilier.",
    whyAfter: "Du får denne påmindelse hver 3. uge efter en afsluttet behandling, til og med oktober.",
    whyMonthly:
      "For behandlingsfrie bigårde får du en påmindelse den 1. i hver måned fra maj til oktober, hvis du ikke har " +
      "talt de seneste 14 dage.",
    stop: "Vil du ikke have flere påmindelser? Frameld dig her:",
    hello: "Hej!",
    report: "Indberet tælling",
    reportFor: (name: string) => `Indberet tælling for ${name}`,
    unsubscribe: "Frameld mig",
    bye: "Hilsen Varroavarsel",
  },
};

/** "da" for Danish, otherwise Norwegian (also for a missing or unknown value). */
export const reminderLang = (value: unknown): ReminderLang =>
  value === "da" ? "da" : "nb"; // exactly "da" (as the site stores it); anything else or missing: Norwegian

function weeksSince(ended: string, due: string) {
  return Math.round((Date.parse(due) - Date.parse(ended)) / (7 * 86_400_000));
}

export function reminderEmail(
  siteUrl: string,
  unsubscribeToken: string,
  items: DueReminder[],
  lang: ReminderLang = "nb",
): ReminderEmail {
  const T = TEXT[lang];
  const date = (iso: string) =>
    new Date(iso + "T12:00:00Z").toLocaleDateString(T.locale, { day: "numeric", month: "long", timeZone: "UTC" });
  const month = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString(T.locale, { month: "long", timeZone: "UTC" });
  const site = siteUrl.replace(/\/$/, "");
  const unsubscribeUrl = `${site}/avmeld?token=${encodeURIComponent(unsubscribeToken)}`;
  const monthlyOnly = items.every((r) => r.kind === "monthly");
  const anyMonthly = items.some((r) => r.kind === "monthly");
  const lines = items.map((r, i) => {
    const name = r.apiary_name?.trim() || T.apiary(i + 1);
    return {
      name,
      text:
        r.kind === "monthly" || !r.treatment_ended
          ? T.monthly(name, month(r.due_on))
          : T.ended(name, date(r.treatment_ended), weeksSince(r.treatment_ended, r.due_on)),
      url: `${site}/meld-inn?bigard=${encodeURIComponent(r.apiary_id)}`,
    };
  });
  const subject = items.length === 1 ? T.subjectOne(lines[0].name) : T.subject;
  const intro = monthlyOnly ? T.introMonthly : T.intro;
  const why = [
    ...(items.some((r) => r.kind !== "monthly") ? [T.whyAfter] : []),
    ...(anyMonthly ? [T.whyMonthly] : []),
  ].join(" ");
  const stop = T.stop;

  const text = [
    T.hello,
    "",
    intro,
    "",
    ...lines.flatMap((l) => [l.text, `${T.report}: ${l.url}`, ""]),
    why,
    `${stop} ${unsubscribeUrl}`,
    "",
    T.bye,
  ].join("\n");

  const html = `<!doctype html><html lang="${lang}"><body style="font-family:system-ui,sans-serif;color:#1c1917;line-height:1.5">
<p>${esc(T.hello)}</p>
<p>${esc(intro)}</p>
<ul>${lines
    .map((l) => `<li>${esc(l.text)}<br><a href="${esc(l.url)}">${esc(T.reportFor(l.name))}</a></li>`)
    .join("")}</ul>
<p style="color:#57534e;font-size:14px">${esc(why)}<br>${esc(stop)} <a href="${esc(unsubscribeUrl)}">${esc(T.unsubscribe)}</a></p>
<p>${esc(T.bye)}</p>
</body></html>`;

  return { subject, text, html, unsubscribeUrl };
}
