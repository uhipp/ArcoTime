import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { alleZeilen } from "@/lib/alle-zeilen";
import type { Kunde } from "@/lib/types";
import { ListenTabelle } from "@/components/listen-tabelle";
import { SpaltenWahl } from "@/components/spalten-wahl";
import { speichereSpaltenwahl } from "@/app/actions/spaltenwahl";
import { sichtbareSpalten, sortiere, type Spalte } from "@/lib/listen-spalten";
import { begriff, getBegriffe, neuLabel } from "@/lib/begriffe";

// Spaltenkatalog der Kundenliste.
//
// Er bietet mehr an, als die Liste ungefragt zeigt: Telefon und Adresse
// braucht die Disposition täglich, in der Buchhaltung stehen sie nur im
// Weg. Was "aus" trägt, ist zunächst ausgeblendet und lässt sich über
// "Spalten" dazuholen.
/**
 * Wie viele Zeilen diese Liste höchstens lädt.
 *
 * Gemessen am 02.01.2027 an einem Mandanten mit 10'000 Adressen: Ohne
 * Grenze braucht die Seite 1,3 Sekunden und liefert 7,7 MB an den
 * Browser – auf einer Baustelle über Mobilfunk ist das keine Liste
 * mehr, sondern eine Wartezeit. Mit 2000 sind es rund 1,5 MB.
 *
 * Die Grenze ist sichtbar, nicht still: Darüber steht, wie viele von
 * wie vielen da sind und dass Sortieren nur auf das Geladene wirkt.
 * Eine echte Seitenblätterung mit Sortierung in der Datenbank wäre die
 * saubere Lösung – sie ändert aber, wie die Liste bedient wird, und
 * das ist eine Entscheidung und keine Korrektur.
 */
const HOECHSTENS = 2000;

const SPALTEN: Spalte<Kunde>[] = [
  {
    key: "name",
    titel: "Name",
    fest: true,
    wert: (k) => [k.vorname, k.name].filter(Boolean).join(" ") || null,
    zelle: (k) => (
      <span className="flex items-center gap-2">
        <Link href={`/kunden/${k.id}`} className="text-arcos-steel hover:underline">
          {k.vorname ? `${k.vorname} ` : ""}
          {k.name}
        </Link>
        {/* Die Liste IST das Adressbuch und zeigt deshalb auch Partner ohne
            Kundenrolle – ein Eigentümer wäre sonst nicht erreichbar. Dann
            muss sie es aber sagen (0074). */}
        {!k.ist_kunde && (
          <span
            title="Geschäftspartner ohne Kundenrolle – erscheint nicht in der Auswahl eines Auftrags"
            className="rounded bg-gray-100 text-gray-500 text-xs px-1.5 py-0.5"
          >
            nur Adresse
          </span>
        )}
      </span>
    ),
  },
  {
    key: "strasse",
    titel: "Strasse",
    aus: true,
    wert: (k) => k.strasse,
    zelle: (k) => [k.strasse, k.hausnummer].filter(Boolean).join(" ") || "–",
  },
  {
    key: "plz",
    titel: "PLZ",
    aus: true,
    wert: (k) => k.plz,
    zelle: (k) => k.plz ?? "–",
    klasse: "px-4 py-2 whitespace-nowrap",
  },
  { key: "ort", titel: "Ort", wert: (k) => k.ort, zelle: (k) => k.ort ?? "–" },
  {
    key: "telefon",
    titel: "Telefon",
    aus: true,
    wert: (k) => k.telefon,
    zelle: (k) =>
      k.telefon ? (
        <a href={`tel:${k.telefon}`} className="text-arcos-steel hover:underline">
          {k.telefon}
        </a>
      ) : (
        "–"
      ),
    klasse: "px-4 py-2 whitespace-nowrap",
  },
  {
    key: "email",
    titel: "E-Mail",
    wert: (k) => k.email,
    zelle: (k) =>
      k.email ? (
        <a href={`mailto:${k.email}`} className="text-arcos-steel hover:underline">
          {k.email}
        </a>
      ) : (
        "–"
      ),
  },
  {
    key: "schluessel",
    titel: "Adress-Schlüssel",
    wert: (k) => k.adress_schluessel,
    zelle: (k) => k.adress_schluessel ?? "–",
  },
  {
    key: "rabatt",
    titel: "Rabatt",
    aus: true,
    wert: (k) => k.standard_rabatt_prozent,
    zelle: (k) =>
      k.standard_rabatt_prozent ? `${k.standard_rabatt_prozent} %` : "–",
    klasse: "px-4 py-2 whitespace-nowrap",
  },
];

export default async function KundenPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; richtung?: string; nur?: string }>;
}) {
  const params = await searchParams;
  const { q, sort, richtung, nur } = params;
  const supabase = await createClient();
  // Wie dieser Betrieb den Bereich nennt (0073).
  const begriffe = await getBegriffe();

  // Dieselben Filter, nur gezählt – damit der Hinweis unten eine echte
  // Zahl nennt und keine geratene.
  const zaehle = () => {
    let query = supabase.from("kunden").select("id", { count: "exact", head: true });
    if (nur === "kunden") query = query.eq("ist_kunde", true);
    if (nur === "adressen") query = query.eq("ist_kunde", false);
    if (q) {
      query = query.or(
        `name.ilike.%${q}%,vorname.ilike.%${q}%,ort.ilike.%${q}%,adress_schluessel.ilike.%${q}%`
      );
    }
    return query;
  };

  // Seitenweise, bis nichts mehr kommt.
  //
  // Vorher stand hier eine Abfrage ohne Grenze – und PostgREST gibt
  // lautlos höchstens 1000 Zeilen heraus. Bei 27 Adressen fällt das
  // nicht auf, bei 1200 fehlen 200, ohne dass es jemand der Liste
  // ansieht. Genau dieser Fehler war am 26.12.2026 im Export, im
  // Zeitkonto und in den Auswertungen; hier ist er übersehen worden,
  // weil der Prüfer nur anschlägt, wo heute schon viele Zeilen stehen.
  //
  // Sortiert wird weiterhin in der Anwendung (lib/sortierung.ts), und
  // das bleibt nur richtig, solange wirklich ALLES geladen ist – der
  // Grund, warum hier geblättert und nicht begrenzt wird.
  const holeSeite = (von: number, bis: number) => {
    let query = supabase
      .from("kunden")
      .select("*")
      // Eindeutig sortieren, sonst liefert das Blättern Doppelte und
      // lässt andere Zeilen aus (siehe lib/alle-zeilen.ts).
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(von, bis);

    // Die Liste IST das Adressbuch: Sie hält Kunden UND Adressen ohne
    // Kundenrolle – Eigentümer, Architekten, Ämter. Der Filter macht aus
    // einer Liste drei Sichten, ohne die Daten zu trennen (0083).
    if (nur === "kunden") query = query.eq("ist_kunde", true);
    if (nur === "adressen") query = query.eq("ist_kunde", false);

    if (q) {
      query = query.or(
        `name.ilike.%${q}%,vorname.ilike.%${q}%,ort.ilike.%${q}%,adress_schluessel.ilike.%${q}%`
      );
    }
    return query;
  };

  const [{ daten, fehler: ladeFehler }, { count: gesamt }] = await Promise.all([
    alleZeilen<Kunde>(
      holeSeite as unknown as (
        von: number,
        bis: number
      ) => PromiseLike<{ data: Kunde[] | null; error: { message: string } | null }>,
      { schluessel: (k) => k.id, kappenBei: HOECHSTENS }
    ),
    zaehle(),
  ]);
  const error = ladeFehler ? { message: ladeFehler } : null;
  const kunden = sortiere(daten, SPALTEN, sort, richtung);
  const abgeschnitten = (gesamt ?? 0) > daten.length;

  const { sichtbar, gewaehlt } = await sichtbareSpalten("kunden", SPALTEN);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold">{begriff(begriffe, "adresse", "mehrzahl")}</h1>
        <Link
          href="/kunden/neu"
          className="rounded bg-arcos-steel text-white text-sm font-medium px-4 py-2 hover:bg-arcos-navy"
        >
          + {neuLabel(begriffe, "adresse")}
        </Link>
      </div>

      {/* Eine Liste, die abschneidet, muss es sagen – und auch, WORAN
          sie abschneidet. Sortiert und gesucht wird in der Anwendung,
          also wirken beide nur auf das, was geladen ist. Das zu
          verschweigen wäre derselbe Fehler wie die stille
          1000-Zeilen-Grenze, nur eine Stufe höher. */}
      {abgeschnitten && (
        <div className="mb-4 rounded bg-amber-50 text-amber-900 text-sm px-3 py-2">
          <strong>
            {daten.length.toLocaleString("de-CH")} von{" "}
            {(gesamt ?? 0).toLocaleString("de-CH")} Einträgen
          </strong>{" "}
          – die ersten nach Name. Sortieren und Spaltenwahl wirken nur auf diese{" "}
          {daten.length.toLocaleString("de-CH")}. Für die übrigen oben suchen oder
          filtern.
        </div>
      )}

      {/* Drei Sichten auf eine Liste. „nur Adressen" zeigt, wen man im
          Adressbuch führt, ohne dass ein Auftrag an ihn geht – nach solchen
          Zeilen sucht man sonst mit der Suchfunktion nach dem Vermerk. */}
      <div className="mb-4 flex flex-wrap items-center gap-1 text-sm">
        {[
          { wert: "", titel: "Alle" },
          { wert: "kunden", titel: `nur ${begriff(begriffe, "kunde", "mehrzahl")}` },
          { wert: "adressen", titel: "nur Adressen" },
        ].map((f) => {
          const aktiv = (nur ?? "") === f.wert;
          const ziel = new URLSearchParams();
          if (q) ziel.set("q", q);
          if (sort) ziel.set("sort", sort);
          if (richtung) ziel.set("richtung", richtung);
          if (f.wert) ziel.set("nur", f.wert);
          const abfrage = ziel.toString();
          return (
            <Link
              key={f.wert || "alle"}
              href={abfrage ? `/kunden?${abfrage}` : "/kunden"}
              className={`rounded border px-3 py-1.5 ${
                aktiv
                  ? "border-arcos-steel bg-arcos-steel text-white"
                  : "border-gray-300 hover:bg-gray-50"
              }`}
            >
              {f.titel}
            </Link>
          );
        })}
      </div>

      <div className="mb-4 flex items-start justify-between gap-3">
        <form className="flex-1">
          <input
            type="text"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Suche nach Name, Ort, Adress-Schlüssel…"
            className="w-full max-w-sm rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
          />
          {/* Eine Suche darf die eingestellte Sortierung nicht verwerfen –
              das Formular schickt sonst nur "q" ab. */}
          {sort && <input type="hidden" name="sort" value={sort} />}
          {richtung && <input type="hidden" name="richtung" value={richtung} />}
          {nur && <input type="hidden" name="nur" value={nur} />}
        </form>

        <SpaltenWahl
          alle={SPALTEN.map(({ key, titel, fest }) => ({ key, titel, fest }))}
          gewaehlt={gewaehlt}
          action={speichereSpaltenwahl.bind(null, "kunden", "/kunden")}
        />
      </div>

      {error && (
        <div className="rounded bg-red-50 text-red-700 text-sm px-3 py-2 mb-4">
          {error.message}
        </div>
      )}

      <ListenTabelle
        spalten={sichtbar}
        zeilen={kunden}
        basis="/kunden"
        params={params}
        leerText={
          nur === "adressen"
            ? "Keine Adressen ohne Kundenrolle gefunden."
            : `Keine ${begriff(begriffe, nur === "kunden" ? "kunde" : "adresse", "mehrzahl")} gefunden.`
        }
      />
    </div>
  );
}
