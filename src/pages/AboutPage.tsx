import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { formatNumber, PRIVACY_POLICY_VERSION, STATUS_COLORS, summarizeThresholds } from "../lib/labels";
import type { CellStatus, Threshold } from "../lib/types";
import { APP_COUNTRY } from "../config";
import { DANISH_ENABLED, lang, t } from "../i18n";

// Data controller and contact (not translated).
const CONTROLLER = "Eikely Honning AS";
const CONTACT_EMAIL = "kontakt@varroavarsel.org";

function DeleteAccount() {
  const { session, signOut } = useAuth();
  const navigate = useNavigate();
  const [confirmText, setConfirmText] = useState("");
  const [state, setState] = useState<"idle" | "deleting" | "error">("idle");

  if (!session) {
    return <p className="text-stone-700">{t.about.deleteLoginFirst}</p>;
  }

  async function del() {
    setState("deleting");
    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
      setState("error");
      return;
    }
    await signOut();
    navigate("/", { replace: true });
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4">
      <p className="mb-3 text-sm text-red-900">
        {t.about.deleteWarningPrefix}
        <strong>{t.about.deleteWord}</strong>
        {t.about.deleteWarningSuffix}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          className="rounded border border-red-300 px-3 py-2"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          aria-label={t.about.deleteConfirmLabel}
        />
        <button
          disabled={confirmText !== t.about.deleteWord || state === "deleting"}
          onClick={del}
          className="rounded bg-red-700 px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {state === "deleting" ? t.about.deleting : t.about.deleteButton}
        </button>
      </div>
      {state === "error" && <p className="mt-2 text-sm text-red-800">{t.about.deleteError}</p>}
    </div>
  );
}

export default function AboutPage() {
  const [thresholds, setThresholds] = useState<Threshold[]>([]);

  useEffect(() => {
    supabase
      .from("thresholds")
      .select("country, method, month, green_below, red_above, week_from, week_to")
      .eq("country", APP_COUNTRY)
      .then(({ data }) => setThresholds((data ?? []) as Threshold[]));
  }, []);

  // Scroll to #section on arrival and when the hash changes (footer link while on this page). Again once the
  // thresholds table has loaded, since it moves the sections below it.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, thresholds.length]);

  const rows = summarizeThresholds(thresholds);
  const statuses: CellStatus[] = ["green", "orange", "red", "insufficient"];

  const H2 = "mb-2 scroll-mt-4 text-xl font-semibold";
  const H3 = "mt-4 font-semibold";
  const toc: [string, string][] = [
    ["kart", t.about.howTitle],
    ["farger", t.about.colorsTitle],
    ["reinvasjon", t.about.reinvasionTitle],
    ["tidslinje", t.about.timelineLossTitle],
    ["behandlingsfri", t.about.treatmentFreeTitle],
    ["personvern", t.about.privacyTitle],
    ["kontakt", t.about.contactTitle],
    ...(t.about.showSupport ? ([["bidra", t.about.supportTitle]] as [string, string][]) : []),
  ];
  const mail = <a className="text-honey-700 underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

  return (
    <article className="mx-auto max-w-2xl space-y-8 p-4 leading-relaxed sm:p-6">
      <section id="om">
        <h1 className="mb-2 text-2xl font-bold">{t.about.title}</h1>
        {lang === "da" && (
          <p role="note" className="mb-3 rounded-lg border border-honey-100 bg-honey-50 p-3 text-sm">
            {t.about.betaNote}
          </p>
        )}
        <p>{t.about.intro}</p>
      <nav aria-labelledby="innhold" className="mt-4 rounded-lg border border-stone-200 bg-white px-4 py-3">
        <h2 id="innhold" className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">{t.about.tocTitle}</h2>
        <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {toc.map(([id, title]) => (
            <li key={id}>
              <a href={`#${id}`} className="block py-1 text-honey-700 underline">{title}</a>
            </li>
          ))}
        </ol>
      </nav>
        <h3 className={H3}>{t.about.remindersTitle}</h3>
        <p>{t.about.reminders}</p>
      </section>

      <section id="kart">
        <h2 className={H2}>{t.about.howTitle}</h2>
        <p className="mb-3">{t.about.how}</p>
        <ul className="mb-4 space-y-2">
          {statuses.map((s) => (
            <li key={s} className="flex items-start gap-2">
              <span className="mt-1.5 inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: STATUS_COLORS[s] }} />
              <span>
                <strong>{t.status.labels[s]}:</strong> {t.status.descriptions[s]}
              </span>
            </li>
          ))}
        </ul>
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-300">
                  <th className="py-1 pr-3">{t.about.table.method}</th>
                  <th className="py-1 pr-3">{t.about.table.months}</th>
                  <th className="py-1 pr-3">{t.about.table.greenBelow}</th>
                  <th className="py-1">{t.about.table.redAbove}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.method}-${r.months}`} className="border-b border-stone-200">
                    <td className="py-1 pr-3">{t.methods[r.method].label}</td>
                    <td className="py-1 pr-3">{r.months}</td>
                    <td className="py-1 pr-3">
                      {t.about.table.below(`${formatNumber(r.green_below)} ${t.methods[r.method].unit}`)}
                    </td>
                    <td className="py-1">
                      {r.green_below === r.red_above
                        ? t.about.table.orMore(`${formatNumber(r.red_above)} ${t.methods[r.method].unit}`)
                        : t.about.table.above(`${formatNumber(r.red_above)} ${t.methods[r.method].unit}`)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-stone-600">{t.about.tableNote}</p>
            {rows.some((r) => r.green_below === r.red_above) && (
              <p className="mt-1 text-xs text-stone-600">{t.about.noModerate}</p>
            )}
          </div>
        )}
        <p className="mt-3 text-sm">{t.about.countryDifference}</p>
        <p className="mt-2 text-sm">{t.about.co2}</p>
      </section>

      <section id="farger">
        <h2 className={H2}>{t.about.colorsTitle}</h2>
        <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
          <p>{t.about.colorsNote}</p>
        </div>
      </section>

      <section id="reinvasjon">
        <h2 className={H2}>{t.about.reinvasionTitle}</h2>
        <p>{t.about.reinvasion}</p>
      </section>

      <section id="tidslinje">
        <h2 className={H2}>{t.about.timelineLossTitle}</h2>
        <h3 className={H3}>{t.about.timelineTitle}</h3>
        <p>{t.about.timeline}</p>
        <h3 className={H3}>{t.about.lossTitle}</h3>
        <p>{t.about.loss}</p>
      </section>

      <section id="behandlingsfri">
        <h2 className={H2}>{t.about.treatmentFreeTitle}</h2>
        <h3 className={H3}>{t.treatmentFree.definitionTitle}</h3>
        <p>{t.treatmentFree.definition}</p>
        <p className="mt-3">{t.treatmentFree.articlesTitle}</p>
        <ul className="list-disc space-y-1 pl-5">
          {t.treatmentFree.articles.map((a) => (
            <li key={a.url}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-honey-700 underline">{a.title}</a>
            </li>
          ))}
        </ul>
      </section>

      <section id="personvern">
        <h2 className={H2}>{t.about.privacyTitle}</h2>
        <p className="mb-2 text-sm text-stone-600">{t.about.version(PRIVACY_POLICY_VERSION)}</p>
        <h3 className={H3}>{t.about.storedTitle}</h3>
        <ul className="list-disc space-y-1 pl-5">
          {(DANISH_ENABLED ? [...t.about.stored, t.about.storedLanguage] : t.about.stored).map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <h3 className={H3}>{t.about.visibleTitle}</h3>
        <ul className="list-disc space-y-1 pl-5">
          {t.about.visible.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <h3 className={H3}>{t.about.whereTitle}</h3>
        <p>{t.about.where}</p>
        <h3 className={H3}>{t.about.rightsTitle}</h3>
        <p>{t.about.rights}</p>
        <h3 id="slett-konto" className={`${H3} scroll-mt-4`}>{t.about.deleteTitle}</h3>
        <div className="mt-2">
          <DeleteAccount />
        </div>
      </section>

      <section id="kontakt">
        <h2 className={H2}>{t.about.contactTitle}</h2>
        <h3 className={H3}>{t.about.controllerTitle}</h3>
        <p>
          {CONTROLLER} · {mail}
        </p>
        <h3 id="meld-fra" className={`${H3} scroll-mt-4`}>{t.about.reportTitle}</h3>
        <p>
          {t.about.reportText}
          {mail}
          {t.about.reportSuffix}
        </p>
      </section>

      {t.about.showSupport && (
        <section id="bidra">
          <h2 className={H2}>{t.about.supportTitle}</h2>
          <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
            {t.about.support.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
