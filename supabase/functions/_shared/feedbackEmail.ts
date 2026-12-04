// E-mail to the contact address for one piece of feedback (Norwegian). Pure function so it can be tested;
// used by notify-feedback. The user's e-mail address is never in the subject; it is only used as Reply-To
// so the controller can answer.

export type FeedbackCategory = "suggestion" | "bug" | "privacy" | "other";

export type Feedback = { id: string; category: FeedbackCategory | null; message: string; created_at: string };

export type FeedbackEmail = { subject: string; text: string; html: string };

export const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  suggestion: "Forslag",
  bug: "Feil",
  privacy: "Personvern",
  other: "Annet",
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function when(iso: string) {
  return new Date(iso).toLocaleString("nb-NO", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Oslo",
  });
}

export function feedbackEmail(f: Feedback): FeedbackEmail {
  const category = f.category ? CATEGORY_LABELS[f.category] : "Uten kategori";
  const subject = `Nytt innspill til Varroavarsel: ${category}`;
  const meta = `Kategori: ${category}\nMottatt: ${when(f.created_at)}\nInnspill-id: ${f.id}`;
  const text = [meta, "", f.message, "", "Svar på denne e-posten for å svare innsenderen."].join("\n");
  const html = `<!doctype html><html lang="nb"><body style="font-family:system-ui,sans-serif;color:#1c1917;line-height:1.5">
<p style="color:#57534e;font-size:14px">${esc(meta).replace(/\n/g, "<br>")}</p>
<p style="white-space:pre-wrap">${esc(f.message)}</p>
<p style="color:#57534e;font-size:14px">Svar på denne e-posten for å svare innsenderen.</p>
</body></html>`;
  return { subject, text, html };
}
