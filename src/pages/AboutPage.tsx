import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import {
  COUNT_METHODS,
  PRIVACY_POLICY_VERSION,
  STATUS_COLORS,
  STATUS_DESCRIPTIONS,
  STATUS_LABELS,
  summarizeThresholds,
} from "../lib/labels";
import type { CellStatus, Threshold } from "../lib/types";

// TODO før lansering: fyll inn behandlingsansvarlig og kontaktadresse.
const CONTROLLER = "[NAVN]";
const CONTACT_EMAIL = "[E-POST]";

function DeleteAccount() {
  const { session, signOut } = useAuth();
  const navigate = useNavigate();
  const [confirmText, setConfirmText] = useState("");
  const [state, setState] = useState<"idle" | "deleting" | "error">("idle");

  if (!session) {
    return <p className="text-stone-700">Logg inn for å slette kontoen din og alle data.</p>;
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
        Sletter kontoen din, alle bigårder, tellinger, behandlinger, tapstall og samtykket ditt for godt. Dette kan
        ikke angres. Skriv <strong>SLETT</strong> for å bekrefte.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          className="rounded border border-red-300 px-3 py-2"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          aria-label="Skriv SLETT for å bekrefte"
        />
        <button
          disabled={confirmText !== "SLETT" || state === "deleting"}
          onClick={del}
          className="rounded bg-red-700 px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {state === "deleting" ? "Sletter …" : "Slett konto og alle data"}
        </button>
      </div>
      {state === "error" && <p className="mt-2 text-sm text-red-800">Noe gikk galt. Prøv igjen eller kontakt oss.</p>}
    </div>
  );
}

export default function AboutPage() {
  const [thresholds, setThresholds] = useState<Threshold[]>([]);

  useEffect(() => {
    supabase
      .from("thresholds")
      .select("method, month, green_below, red_above")
      .then(({ data }) => setThresholds((data ?? []) as Threshold[]));
  }, []);

  useEffect(() => {
    if (window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    }
  }, []);

  const rows = summarizeThresholds(thresholds);
  const statuses: CellStatus[] = ["green", "orange", "red", "insufficient"];

  return (
    <article className="mx-auto max-w-2xl space-y-8 p-4 leading-relaxed sm:p-6">
      <section>
        <h1 className="mb-2 text-2xl font-bold">Om Varroavarsel</h1>
        <p>
          Varroavarsel er en gratis og reklamefri tjeneste der birøktere frivillig melder inn varroatellinger. Målet er
          å gi alle et bilde av middtrykket i nærområdet, slik at det blir lettere å velge riktig tidspunkt for
          behandling og å oppdage reinvasjon.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-xl font-semibold">Hvordan kartet fungerer</h2>
        <p className="mb-3">
          Norge er delt inn i sekskantede ruter på ca. 6 km på tvers (ca. 36 km²). For hver rute regner vi ut
          medianen av tellingene de siste 4 ukene, per metode, og sammenligner med grensene under. Gir metodene ulik
          farge, vises den verste. Nedfall etter behandling brukes ikke i fargene.
        </p>
        <ul className="mb-4 space-y-2">
          {statuses.map((s) => (
            <li key={s} className="flex items-start gap-2">
              <span className="mt-1.5 inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: STATUS_COLORS[s] }} />
              <span>
                <strong>{STATUS_LABELS[s]}:</strong> {STATUS_DESCRIPTIONS[s]}
              </span>
            </li>
          ))}
        </ul>
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-300">
                  <th className="py-1 pr-3">Metode</th>
                  <th className="py-1 pr-3">Måneder</th>
                  <th className="py-1 pr-3">Grønn under</th>
                  <th className="py-1">Rød over</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.method}-${r.months}`} className="border-b border-stone-200">
                    <td className="py-1 pr-3">{COUNT_METHODS[r.method].label}</td>
                    <td className="py-1 pr-3">{r.months}</td>
                    <td className="py-1 pr-3">
                      {r.green_below.toLocaleString("nb-NO")} {COUNT_METHODS[r.method].unit}
                    </td>
                    <td className="py-1">
                      {r.red_above.toLocaleString("nb-NO")} {COUNT_METHODS[r.method].unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-stone-600">
              Grensene er foreløpige og vil bli justert. Utenfor disse månedene gir ikke metoden farge.
            </p>
          </div>
        )}
      </section>

      <section id="personvern">
        <h2 className="mb-2 text-xl font-semibold">Personvern</h2>
        <p className="mb-2 text-sm text-stone-600">Versjon {PRIVACY_POLICY_VERSION}</p>
        <h3 className="mt-3 font-semibold">Hva vi lagrer</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>E-postadressen din, for innlogging med engangslenke.</li>
          <li>Bigårdenes posisjon, navn og antall bifolk.</li>
          <li>Tellinger, behandlinger og notater du melder inn.</li>
          <li>Tidspunktet da du godtok denne personvernerklæringen.</li>
        </ul>
        <h3 className="mt-3 font-semibold">Hvem som ser hva</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Den nøyaktige posisjonen og navnet på bigårdene dine er bare synlig for deg.</li>
          <li>
            Offentlig vises bare ruter på ca. 6 km med farge, «3+», «5+» eller «10+» birøktere og dato for siste
            telling. Ingen navn, e-postadresser eller bigårder vises noe sted.
          </li>
          <li>En rute vises bare når minst 3 ulike birøktere har meldt inn. Ellers forblir den grå.</li>
          <li>Vi bruker ikke analyseverktøy, sporing eller annonser.</li>
        </ul>
        <h3 className="mt-3 font-semibold">Hvor dataene lagres</h3>
        <p>
          Dataene lagres hos Supabase i EU (Frankfurt). Bakgrunnskartet hentes fra OpenFreeMap, som da ser
          IP-adressen din, slik alle kartfliser krever.
        </p>
        <h3 className="mt-3 font-semibold">Dine rettigheter</h3>
        <p>
          Du kan når som helst slette kontoen din og alle data selv, nederst på denne siden. Du kan også be om innsyn
          eller retting ved å kontakte oss.
        </p>
        <h3 className="mt-3 font-semibold">Behandlingsansvarlig og kontakt</h3>
        <p>
          {CONTROLLER} · <a className="text-honey-700 underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      </section>

      <section id="slett-konto">
        <h2 className="mb-2 text-xl font-semibold">Slett konto</h2>
        <DeleteAccount />
      </section>
    </article>
  );
}
