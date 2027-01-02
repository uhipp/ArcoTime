import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { alleZeilen } from "@/lib/alle-zeilen";
import type { Kunde } from "@/lib/types";
import { ListenTabelle } from "@/components/listen-tabelle";
import { SpaltenWahl } from "@/components/spalten-wahl";
import { speichereSpaltenwahl } from "@/app/actions/spaltenwahl";
import { sichtbareSpalten, sortiere, filterText } from "@/lib/listen-spalten";
import { KUNDEN_SPALTEN } from "@/lib/kunden-spalten";
import {
  baueKundenabfrage,
  filterbareSpalten,
  filterParams,
  kundenfilterAus,
  ladeOrte,
} from "@/lib/kunden-abfrage";
import { SpaltenFilter } from "@/components/spalten-filter";
import { begriff, getBegriffe, neuLabel } from "@/lib/begriffe";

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

const SPALTEN = KUNDEN_SPALTEN;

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

  // Suche, Sicht und Spaltenfilter an einem Ort – dieselbe Abfrage, die
  // auch der Excel-Export baut (lib/kunden-abfrage.ts). Zwei Abfragen,
  // die fast gleich aussehen, driften auseinander, und dann steht in
  // der Datei etwas anderes als auf dem Bildschirm.
  const f = kundenfilterAus(params as Record<string, string | undefined>);

  // Seitenweise, bis nichts mehr kommt – aber höchstens bis HOECHSTENS.
  //
  // Vorher stand hier eine Abfrage ohne Grenze, und PostgREST gibt
  // lautlos höchstens 1000 Zeilen heraus. Bei 27 Adressen fällt das
  // nicht auf, bei 1200 fehlen 200, ohne dass es jemand der Liste
  // ansieht. Genau dieser Fehler war am 26.12.2026 im Export, im
  // Zeitkonto und in den Auswertungen.
  //
  // Sortiert wird weiterhin in der Anwendung (lib/sortierung.ts), und
  // das stimmt nur für das, was geladen ist – deshalb steht über der
  // Liste, wenn gekappt wurde.
  const [{ daten, fehler: ladeFehler, gekappt }, { count: gesamt }, orte] = await Promise.all([
    alleZeilen<Kunde>(
      (von, bis) =>
        baueKundenabfrage(supabase, "*", f)
          // Eindeutig sortieren, sonst liefert das Blättern Doppelte und
          // lässt andere Zeilen aus (siehe lib/alle-zeilen.ts).
          .order("name", { ascending: true })
          .order("id", { ascending: true })
          .range(von, bis) as unknown as PromiseLike<{
          data: Kunde[] | null;
          error: { message: string } | null;
        }>,
      { schluessel: (k) => k.id, kappenBei: HOECHSTENS }
    ),
    baueKundenabfrage(supabase, "id", f, { count: "exact", head: true }),
    // Die vorkommenden Ortschaften für die Auswahl im Filter. Eigene
    // Funktion in der Datenbank (0090), weil PostgREST kein „distinct"
    // kennt.
    ladeOrte(supabase),
  ]);
  const error = ladeFehler ? { message: ladeFehler } : null;
  const kunden = sortiere(daten, SPALTEN, sort, richtung);
  const abgeschnitten = Boolean(gekappt);

  const { sichtbar, gewaehlt } = await sichtbareSpalten("kunden", SPALTEN);

  // Was oben eingestellt ist, nimmt der Export mit. Die Spaltenauswahl
  // nicht – die liest er selbst aus der Datenbank, sie gehört zur
  // Person und nicht in eine Adresse.
  const aktiveFilter = filterText(SPALTEN, f.filter);
  const ohneFilter = `/kunden?${new URLSearchParams(
    Object.entries({ q, nur, sort, richtung }).filter(([, v]) => v) as [string, string][]
  ).toString()}`;

  const exportParams = filterParams(f);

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
      {/* Ein aktiver Filter MUSS sichtbar sein, auch wenn das Fenster zu
          ist. Eine gefilterte Liste, die aussieht wie die ganze, ist die
          Sorte Irrtum, die man erst im Serienbrief bemerkt. */}
      {aktiveFilter.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-arcos-steel/10 px-3 py-2 text-sm text-arcos-navy">
          <span>
            <strong>Gefiltert:</strong> {aktiveFilter.join(" · ")} –{" "}
            {(gesamt ?? 0).toLocaleString("de-CH")}{" "}
            {(gesamt ?? 0) === 1 ? "Eintrag" : "Einträge"}
          </span>
          <Link href={ohneFilter} className="text-arcos-steel hover:underline">
            Filter entfernen
          </Link>
        </div>
      )}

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
          {/* Die Spaltenfilter gehen durch die Suche hindurch mit, sonst
              fallen sie beim Tippen lautlos weg. */}
          {[...filterParams({ ...f, q: undefined, nur: undefined }).entries()].map(
            ([name, wert]) => (
              <input key={name} type="hidden" name={name} value={wert} />
            )
          )}
        </form>

        <div className="flex items-center gap-2 shrink-0">
          <SpaltenFilter
            alle={filterbareSpalten().map(({ key, titel, filterArt }) => ({
              key,
              titel,
              art: filterArt ?? "vorhanden",
              // Die Auswahlliste bekommt nur, wer eine braucht.
              werte:
                filterArt === "auswahl"
                  ? orte.map((o) => ({ wert: o.ort, anzahl: o.anzahl }))
                  : undefined,
            }))}
          />
          <SpaltenWahl
            alle={SPALTEN.map(({ key, titel, fest }) => ({ key, titel, fest }))}
            gewaehlt={gewaehlt}
            action={speichereSpaltenwahl.bind(null, "kunden", "/kunden")}
          />
          {/* Ein Link und kein Knopf: Der Browser lädt die Datei selbst,
              und die Seite bleibt stehen, wo sie ist. Die Adresse trägt
              dieselben Filter, die oben wirken. */}
          <a
            href={`/api/kunden/export?${exportParams.toString()}`}
            className="rounded border bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 whitespace-nowrap"
            title="Die sichtbaren Spalten als Excel-Datei – mit allen Zeilen, die die Filter treffen"
          >
            Excel
          </a>
        </div>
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
