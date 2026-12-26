import Link from "next/link";
import { alleZeilen } from "@/lib/alle-zeilen";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/get-profile";
import {
  heuteIso,
  label,
  verschieben,
  zeitraumFuer,
  formatDatumCH,
  type Ansicht,
} from "@/lib/date-utils";
import type { ZeiteintragMitDetails } from "@/lib/types";
import { mengeLabel } from "@/lib/menge";
import { darf } from "@/lib/berechtigungen";
import { begriff, getBegriffe } from "@/lib/begriffe";
import { standorteAktiv } from "@/lib/standorte";

type SearchParams = {
  ansicht?: string;
  datum?: string;
  kunde_id?: string;
  projekt_id?: string;
  klasse_id?: string;
  mitarbeiter_id?: string;
  gruppieren?: string;
};

function baueQuery(params: SearchParams, overrides: Partial<SearchParams>) {
  const merged = { ...params, ...overrides };
  const qs = new URLSearchParams();
  Object.entries(merged).forEach(([k, v]) => {
    if (v) qs.set(k, v);
  });
  return `/auswertungen?${qs.toString()}`;
}

export default async function AuswertungenPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const ansicht: Ansicht =
    params.ansicht === "tag" || params.ansicht === "monat" ? (params.ansicht as Ansicht) : "woche";
  const bezugsdatum = params.datum ?? heuteIso();
  const [von, bis] = zeitraumFuer(ansicht, bezugsdatum);
  // Drei Gruppierungen statt eines Ja/Nein. „" heisst: alle Positionen
  // einzeln, wie bisher.
  const GRUPPIERUNGEN = ["projekt", "klasse", "standort"] as const;
  const gruppieren = (GRUPPIERUNGEN as readonly string[]).includes(params.gruppieren ?? "")
    ? (params.gruppieren as "projekt" | "klasse" | "standort")
    : "";

  const profile = await getCurrentProfile();
  const isAdmin = darf(profile, "auswertungen.alle");
  const supabase = await createClient();

  // Seitenweise, weil PostgREST höchstens 1000 Zeilen herausgibt – lautlos.
  // Die Summen unten entstehen aus genau diesen Zeilen; eine stille Kürzung
  // hiesse zu wenig Stunden und zu wenig Umsatz in einer Auswertung, der
  // man das nicht ansieht.
  //
  // Wie gross das werden kann: Die Seite kennt nur Tag, Woche und Monat.
  // Zehn Mitarbeitende mit vier Positionen am Tag kommen im Monat auf rund
  // 880 Zeilen, bleiben also knapp darunter; ab etwa zwölf Mitarbeitenden
  // wurde der Monat abgeschnitten. Mehr als zwei, drei Seiten sind es
  // deshalb nie – Blättern genügt hier, und die ganze Rechnung (Mengen je
  // Klasse, gemischte Einheiten) bleibt an einer Stelle statt zur Hälfte
  // in SQL.
  //
  // Die Sortierung braucht id als eindeutiges letztes Feld: datum und
  // start_zeit sind beide mehrdeutig, und beim Blättern erschiene sonst
  // eine Zeile doppelt, während eine andere fehlt (siehe alleZeilen()).
  const ladeSeite = (vonZeile: number, bisZeile: number) => {
    let query = supabase
      .from("v_zeiteintraege")
      .select("*")
      // Entwürfe zählen nicht – siehe 0036.
      .eq("vorlaeufig", false)
      .gte("datum", von)
      .lte("datum", bis);

    if (params.kunde_id) query = query.eq("kunde_id", params.kunde_id);
    if (params.projekt_id) query = query.eq("projekt_id", params.projekt_id);
    if (params.klasse_id) query = query.eq("klasse_id", params.klasse_id);
    if (params.mitarbeiter_id) query = query.eq("mitarbeiter_id", params.mitarbeiter_id);

    return query
      .order("datum", { ascending: true })
      .order("start_zeit", { ascending: true })
      .order("id", { ascending: true })
      .range(vonZeile, bisZeile) as unknown as PromiseLike<{
      data: ZeiteintragMitDetails[] | null;
      error: { message: string } | null;
    }>;
  };

  // Alle Queries unabhängig voneinander gleichzeitig statt nacheinander
  // abschicken (die Haupt-Query hängt nicht von den Filter-Listen ab).
  const [
    begriffe,
    ortsebene,
    { data: kunden },
    { data: projekte },
    { data: klassen },
    { data: mitarbeitende },
    eintraege,
  ] = await Promise.all([
    getBegriffe(),
    standorteAktiv(),
    supabase.from("kunden").select("id, name, vorname").order("name"),
    supabase
      .from("projekte")
      .select("*, kunden(name, vorname), standorte(id, bezeichnung, ort)")
      .order("bezeichnung"),
    supabase
      .from("artikelklassen")
      .select("id, bezeichnung, menge_summieren")
      .order("sortierung"),
    isAdmin
      ? supabase.from("profiles").select("id, name").order("name")
      : Promise.resolve({ data: null }),
    alleZeilen<ZeiteintragMitDetails>(ladeSeite, { schluessel: (z) => z.id }),
  ]);
  const zeilen = eintraege.daten;
  const error = eintraege.fehler;

  // Mengenartikel (km, Spesen, Material) haben menge_stunden = null und
  // dürfen nicht als Arbeitszeit gezählt werden – sie fliessen nur in den
  // Betrag ein. Number(null) wäre 0, aber explizit ist es hier klarer.
  const stundenVon = (z: ZeiteintragMitDetails) => Number(z.menge_stunden ?? 0);

  const summeStunden = zeilen.reduce((s, z) => s + stundenVon(z), 0);
  const summeBetrag = zeilen.reduce((s, z) => s + Number(z.betrag), 0);

  // Drei Gruppierungen, eine Rechnung.
  //
  // Die Mengenfrage stellt sich nur je Artikelklasse: Eine Klasse kann Farbe
  // in Liter und Pinsel in Stück enthalten, und „60" darüber wäre
  // bedeutungslos. Deshalb sagt die Klasse selbst, ob ihre Menge eine Summe
  // verträgt (artikelklassen.menge_summieren, 0084); sagt sie nein, steht in
  // der Mengenspalte ein Strich und nur der Betrag zählt.
  //
  // Bei Auftrag und Einsatzort gibt es die Frage nicht: Dort steht die DAUER
  // in Stunden, und die ist über alle Zeilen dieselbe Einheit.
  const klassenInfo = new Map(
    ((klassen ?? []) as { id: string; bezeichnung: string; menge_summieren?: boolean }[]).map(
      (k) => [k.id, k]
    )
  );

  // Der Einsatzort hängt am Auftrag (0077). Die View kennt ihn nicht, also
  // kommt die Zuordnung aus der Auftragsliste, die ohnehin geladen ist –
  // billiger als eine zweite Abfrage oder eine breitere View.
  type ProjektMitOrt = {
    id: string;
    standorte?: { id: string; bezeichnung: string; ort: string | null } | null;
  };
  const ortVonProjekt = new Map<string, { id: string; titel: string; ort: string | null }>();
  for (const pr of (projekte ?? []) as unknown as ProjektMitOrt[]) {
    const st = Array.isArray(pr.standorte) ? pr.standorte[0] : pr.standorte;
    if (st) ortVonProjekt.set(pr.id, { id: st.id, titel: st.bezeichnung, ort: st.ort });
  }

  type Gruppe = {
    titel: string;
    zusatz: string;
    anzahl: number;
    stunden: number;
    menge: number;
    einheit: string | null;
    mengeZeigen: boolean;
    betrag: number;
  };

  const gruppen = new Map<string, Gruppe>();
  for (const z of zeilen) {
    let schluessel: string;
    let titel: string;
    let zusatz: string;
    let mengeZeigen = false;
    let einheit: string | null = null;

    if (gruppieren === "klasse") {
      schluessel = z.klasse_id ?? "ohne";
      titel = z.klasse_bezeichnung ?? "Ohne Klasse";
      const info = z.klasse_id ? klassenInfo.get(z.klasse_id) : undefined;
      // Ohne Klasse wird nicht summiert: Was nicht eingeordnet ist, kann
      // alles sein.
      mengeZeigen = Boolean(z.klasse_id) && info?.menge_summieren !== false;
      einheit = z.einheit ?? null;
      zusatz = mengeZeigen ? (einheit ?? "") : "verschiedene Einheiten";
    } else if (gruppieren === "standort") {
      const ort = ortVonProjekt.get(z.projekt_id);
      schluessel = ort?.id ?? "ohne";
      titel = ort?.titel ?? "Ohne Einsatzort";
      zusatz = ort?.ort ?? "";
    } else {
      schluessel = z.projekt_id;
      titel = z.projekt_bezeichnung;
      zusatz = `${z.vorname ? `${z.vorname} ` : ""}${z.kunde_name}`;
    }

    const bestehend = gruppen.get(schluessel);
    if (bestehend) {
      bestehend.anzahl += 1;
      bestehend.stunden += stundenVon(z);
      bestehend.menge += Number(z.menge_verrechnet ?? 0);
      bestehend.betrag += Number(z.betrag);
      // Tauchen in einer Klasse doch verschiedene Einheiten auf, wird die
      // Menge stumm – lieber ein Strich als eine falsche Zahl.
      if (bestehend.einheit !== null && einheit !== bestehend.einheit) {
        bestehend.mengeZeigen = false;
        bestehend.zusatz = "verschiedene Einheiten";
      }
    } else {
      gruppen.set(schluessel, {
        titel,
        zusatz,
        anzahl: 1,
        stunden: stundenVon(z),
        menge: Number(z.menge_verrechnet ?? 0),
        einheit,
        mengeZeigen,
        betrag: Number(z.betrag),
      });
    }
  }
  const gruppenListe = [...gruppen.values()].sort((a, b) => b.betrag - a.betrag);

  const ansichten: { key: Ansicht; titel: string }[] = [
    { key: "tag", titel: "Tag" },
    { key: "woche", titel: "Woche" },
    { key: "monat", titel: "Monat" },
  ];

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-6">Auswertungen</h1>

      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex rounded border overflow-hidden text-sm">
          {ansichten.map((a) => (
            <Link
              key={a.key}
              href={baueQuery(params, { ansicht: a.key, datum: heuteIso() })}
              className={`px-4 py-1.5 ${
                ansicht === a.key
                  ? "bg-arcos-steel text-white"
                  : "bg-white hover:bg-gray-50"
              }`}
            >
              {a.titel}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2 text-sm">
          <Link
            href={baueQuery(params, { ansicht, datum: verschieben(ansicht, bezugsdatum, -1) })}
            className="rounded border px-3 py-1.5 hover:bg-gray-50"
          >
            ← Zurück
          </Link>
          <span className="font-medium min-w-[10rem] text-center">
            {label(ansicht, von, bis)}
          </span>
          <Link
            href={baueQuery(params, { ansicht, datum: verschieben(ansicht, bezugsdatum, 1) })}
            className="rounded border px-3 py-1.5 hover:bg-gray-50"
          >
            Weiter →
          </Link>
          <Link
            href={baueQuery(params, { ansicht, datum: heuteIso() })}
            className="rounded border px-3 py-1.5 hover:bg-gray-50"
          >
            Heute
          </Link>
        </div>
      </div>

      <form className="bg-white rounded-lg border p-4 mb-6 flex flex-wrap items-end gap-3 text-sm">
        <input type="hidden" name="ansicht" value={ansicht} />
        <input type="hidden" name="datum" value={bezugsdatum} />
        <div>
          <label className="block text-xs text-gray-500 mb-1">Kunde</label>
          <select
            name="kunde_id"
            defaultValue={params.kunde_id ?? ""}
            className="rounded border border-gray-300 px-2 py-1.5 min-w-[10rem]"
          >
            <option value="">Alle</option>
            {kunden?.map((k) => (
              <option key={k.id} value={k.id}>
                {k.vorname ? `${k.vorname} ` : ""}
                {k.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Projekt</label>
          <select
            name="projekt_id"
            defaultValue={params.projekt_id ?? ""}
            className="rounded border border-gray-300 px-2 py-1.5 min-w-[12rem]"
          >
            <option value="">Alle</option>
            {projekte?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.kunden?.vorname ? `${m.kunden.vorname} ` : ""}
                {m.kunden?.name} – {m.bezeichnung}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Klasse</label>
          <select
            name="klasse_id"
            defaultValue={params.klasse_id ?? ""}
            className="rounded border border-gray-300 px-2 py-1.5 min-w-[9rem]"
          >
            <option value="">Alle</option>
            {klassen?.map((k) => (
              <option key={k.id} value={k.id}>
                {k.bezeichnung}
              </option>
            ))}
          </select>
        </div>
        {isAdmin && (
          <div>
            <label className="block text-xs text-gray-500 mb-1">Mitarbeitende</label>
            <select
              name="mitarbeiter_id"
              defaultValue={params.mitarbeiter_id ?? ""}
              className="rounded border border-gray-300 px-2 py-1.5 min-w-[10rem]"
            >
              <option value="">Alle</option>
              {mitarbeitende?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <input type="hidden" name="gruppieren" value={params.gruppieren ?? ""} />
        <button type="submit" className="rounded border px-4 py-1.5 hover:bg-gray-50">
          Filtern
        </button>
        {(params.kunde_id || params.projekt_id || params.klasse_id || params.mitarbeiter_id) && (
          <Link
            href={baueQuery(
              { ansicht, datum: bezugsdatum },
              { kunde_id: "", projekt_id: "", klasse_id: "", mitarbeiter_id: "" }
            )}
            className="text-gray-500 hover:underline"
          >
            Filter zurücksetzen
          </Link>
        )}
      </form>

      <div className="flex gap-2 mb-4 text-sm">
        <Link
          href={baueQuery(params, { gruppieren: "" })}
          className={`px-3 py-1.5 rounded border ${
            !gruppieren ? "bg-gray-100 font-medium" : "hover:bg-gray-50"
          }`}
        >
          Alle Positionen
        </Link>
        {[
          { wert: "projekt", titel: `Nach ${begriff(begriffe, "projekt", "einzahl")}` },
          { wert: "klasse", titel: "Nach Artikelklasse" },
          ...(ortsebene
            ? [{ wert: "standort", titel: `Nach ${begriff(begriffe, "standort", "einzahl")}` }]
            : []),
        ].map((g) => (
          <Link
            key={g.wert}
            href={baueQuery(params, { gruppieren: g.wert })}
            className={`px-3 py-1.5 rounded border ${
              gruppieren === g.wert ? "bg-gray-100 font-medium" : "hover:bg-gray-50"
            }`}
          >
            {g.titel}
          </Link>
        ))}
      </div>

      {error && (
        <div className="rounded bg-red-50 text-red-700 text-sm px-3 py-2 mb-4">
          {error}
        </div>
      )}

      {!gruppieren ? (
        <div className="bg-white rounded-lg border overflow-hidden mb-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-500">
              <tr>
                <th className="px-4 py-2">Datum</th>
                {isAdmin && <th className="px-4 py-2">Mitarbeitende</th>}
                <th className="px-4 py-2">Kunde / Projekt</th>
                <th className="px-4 py-2">Artikel</th>
                <th className="px-4 py-2">Klasse</th>
                <th className="px-4 py-2">Dauer</th>
                <th className="px-4 py-2">Betrag</th>
                {isAdmin && <th className="px-4 py-2"></th>}
              </tr>
            </thead>
            <tbody>
              {zeilen.map((z) => {
                const laeuft = Boolean(z.timer_gestartet_um);
                return (
                  <tr
                    key={z.id}
                    className={`border-t ${laeuft ? "bg-red-50 hover:bg-red-100" : "hover:bg-gray-50"}`}
                  >
                    <td className="px-4 py-2 whitespace-nowrap">{formatDatumCH(z.datum)}</td>
                    {isAdmin && <td className="px-4 py-2">{z.mitarbeiter_name}</td>}
                    <td className="px-4 py-2">
                      {z.vorname ? `${z.vorname} ` : ""}
                      {z.kunde_name} – {z.projekt_bezeichnung}
                    </td>
                    <td className="px-4 py-2">{z.artikel_bezeichnung}</td>
                    <td className="px-4 py-2">{z.klasse_bezeichnung ?? "–"}</td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {laeuft ? (
                        <span className="font-medium text-red-700">⏱ Timer aktiv</span>
                      ) : (
                        mengeLabel(z)
                      )}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {laeuft ? "–" : `CHF ${Number(z.betrag).toFixed(2)}`}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        {z.beleg_id ? (
                          <span className="text-xs text-gray-400">exportiert</span>
                        ) : (
                          <Link
                            // Herkunft mitgeben, damit die Detailseite
                            // den Rückweg hierher anbieten kann – mit
                            // Ansicht und Datum, sonst landet man in einer
                            // anderen Woche als der, aus der man kam.
                            href={`/zeiterfassung/${z.id}?von=auswertungen&ansicht=${ansicht}&datum=${bezugsdatum}`}
                            className={
                              laeuft
                                ? "font-medium text-red-700 hover:underline"
                                : "text-arcos-steel hover:underline"
                            }
                          >
                            {laeuft ? "Stoppen" : "Bearbeiten"}
                          </Link>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {zeilen.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 8 : 6} className="px-4 py-6 text-center text-gray-400">
                    Keine Einträge im gewählten Zeitraum.
                  </td>
                </tr>
              )}
            </tbody>
            {zeilen.length > 0 && (
              <tfoot>
                <tr className="border-t bg-gray-50 font-medium">
                  <td className="px-4 py-2" colSpan={isAdmin ? 5 : 4}>
                    Summe
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">{summeStunden.toFixed(2)} h</td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    CHF {summeBetrag.toFixed(2)}
                  </td>
                  {isAdmin && <td></td>}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
        <div className="bg-white rounded-lg border overflow-hidden mb-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-500">
              <tr>
                <th className="px-4 py-2">
                  {gruppieren === "klasse"
                    ? "Artikelklasse"
                    : gruppieren === "standort"
                      ? begriff(begriffe, "standort", "einzahl")
                      : begriff(begriffe, "projekt", "einzahl")}
                </th>
                <th className="px-4 py-2">
                  {gruppieren === "klasse"
                    ? "Einheit"
                    : gruppieren === "standort"
                      ? "Ort"
                      : begriff(begriffe, "kunde", "einzahl")}
                </th>
                <th className="px-4 py-2">Positionen</th>
                {/* Die Menge nur bei der Klasse: Dort ist sie die Aussage.
                    Bei Auftrag und Ort steht die Dauer, und die ist über
                    alle Zeilen dieselbe Einheit. */}
                {gruppieren === "klasse" ? (
                  <th className="px-4 py-2">Menge</th>
                ) : (
                  <th className="px-4 py-2">Dauer</th>
                )}
                <th className="px-4 py-2">Betrag</th>
              </tr>
            </thead>
            <tbody>
              {gruppenListe.map((g, i) => (
                <tr key={i} className="border-t hover:bg-gray-50">
                  <td className="px-4 py-2">{g.titel}</td>
                  <td className="px-4 py-2 text-gray-500">{g.zusatz || "–"}</td>
                  <td className="px-4 py-2">{g.anzahl}</td>
                  {gruppieren === "klasse" ? (
                    <td className="px-4 py-2 whitespace-nowrap">
                      {g.mengeZeigen ? (
                        `${g.menge.toFixed(2)}${g.einheit ? ` ${g.einheit}` : ""}`
                      ) : (
                        <span
                          title="Diese Klasse führt verschiedene Einheiten – eine Summe darüber wäre bedeutungslos."
                          className="text-gray-400"
                        >
                          –
                        </span>
                      )}
                    </td>
                  ) : (
                    <td className="px-4 py-2 whitespace-nowrap">{g.stunden.toFixed(2)} h</td>
                  )}
                  <td className="px-4 py-2 whitespace-nowrap">CHF {g.betrag.toFixed(2)}</td>
                </tr>
              ))}
              {gruppenListe.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-gray-400">
                    Keine Einträge im gewählten Zeitraum.
                  </td>
                </tr>
              )}
            </tbody>
            {gruppenListe.length > 0 && (
              <tfoot>
                <tr className="border-t bg-gray-50 font-medium">
                  <td className="px-4 py-2" colSpan={3}>
                    Summe
                  </td>
                  {/* Über alle Klassen wird die Menge NICHT summiert – das
                      wäre genau die sinnlose Zahl, die der Schalter
                      verhindert. */}
                  <td className="px-4 py-2 whitespace-nowrap">
                    {gruppieren === "klasse" ? "–" : `${summeStunden.toFixed(2)} h`}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    CHF {summeBetrag.toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {!isAdmin && (
        <p className="text-xs text-gray-400">
          Du siehst hier nur deine eigenen Zeiteinträge.
        </p>
      )}
    </div>
  );
}
