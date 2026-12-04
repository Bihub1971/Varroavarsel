// Reminder e-mail (Norwegian bokmål). Pure function so it can be tested; used by send-reminders.
// When Danish is added, add a Danish variant next to this one.

export type DueReminder = {
  apiary_id: string;
  apiary_name: string | null;
  kind?: "after_treatment" | "monthly"; // default after_treatment
  treatment_ended: string | null; // YYYY-MM-DD; null for monthly
  due_on: string;
};

export type ReminderEmail = { subject: string; text: string; html: string; unsubscribeUrl: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function date(iso: string) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("nb-NO", { day: "numeric", month: "long", timeZone: "UTC" });
}

function month(iso: string) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("nb-NO", { month: "long", timeZone: "UTC" });
}

function weeksSince(ended: string, due: string) {
  return Math.round((Date.parse(due) - Date.parse(ended)) / (7 * 86_400_000));
}

export function reminderEmail(siteUrl: string, unsubscribeToken: string, items: DueReminder[]): ReminderEmail {
  const site = siteUrl.replace(/\/$/, "");
  const unsubscribeUrl = `${site}/avmeld?token=${encodeURIComponent(unsubscribeToken)}`;
  const monthlyOnly = items.every((r) => r.kind === "monthly");
  const anyMonthly = items.some((r) => r.kind === "monthly");
  const lines = items.map((r, i) => {
    const name = r.apiary_name?.trim() || `Bigård ${i + 1}`;
    return {
      name,
      text:
        r.kind === "monthly" || !r.treatment_ended
          ? `${name}: månedens telling (${month(r.due_on)}).`
          : `${name}: behandlingen ble avsluttet ${date(r.treatment_ended)} (${weeksSince(r.treatment_ended, r.due_on)} uker siden).`,
      url: `${site}/meld-inn?bigard=${encodeURIComponent(r.apiary_id)}`,
    };
  });
  const subject = items.length === 1 ? `Tid for ny varroatelling: ${lines[0].name}` : "Tid for ny varroatelling";
  const intro = monthlyOnly
    ? "Det er tid for månedens varroatelling. Jevnlige tellinger gjør det lettere å følge middtrykket gjennom " +
      "sesongen og å oppdage reinvasjon fra nabobigårder eller ville bifolk."
    : "Det er tid for å telle naturlig nedfall igjen. Stiger nedfallet etter behandlingen, kan midd komme inn fra " +
      "nabobigårder eller ville bifolk.";
  const why = [
    ...(items.some((r) => r.kind !== "monthly") ? ["Du får denne påminnelsen hver 3. uke etter avsluttet behandling, ut oktober."] : []),
    ...(anyMonthly ? ["For behandlingsfrie bigårder får du en påminnelse den 1. i hver måned fra mai til oktober, hvis du ikke har talt de siste 14 dagene."] : []),
  ].join(" ");
  const stop = "Vil du ikke ha flere påminnelser? Meld deg av her:";

  const text = [
    "Hei!",
    "",
    intro,
    "",
    ...lines.flatMap((l) => [l.text, `Meld inn telling: ${l.url}`, ""]),
    why,
    `${stop} ${unsubscribeUrl}`,
    "",
    "Hilsen Varroavarsel",
  ].join("\n");

  const html = `<!doctype html><html lang="nb"><body style="font-family:system-ui,sans-serif;color:#1c1917;line-height:1.5">
<p>Hei!</p>
<p>${esc(intro)}</p>
<ul>${lines
    .map((l) => `<li>${esc(l.text)}<br><a href="${esc(l.url)}">Meld inn telling for ${esc(l.name)}</a></li>`)
    .join("")}</ul>
<p style="color:#57534e;font-size:14px">${esc(why)}<br>${esc(stop)} <a href="${esc(unsubscribeUrl)}">Meld meg av</a></p>
<p>Hilsen Varroavarsel</p>
</body></html>`;

  return { subject, text, html, unsubscribeUrl };
}
