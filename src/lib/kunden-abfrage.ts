import type { SupabaseClient } from "@supabase/supabase-js";
import { KUNDEN_SPALTEN } from "@/lib/kunden-spalten";
import { filterAus, type Filterzustand } from "@/lib/listen-spalten";

// Die Abfrage hinter der Adressliste – an EINER Stelle.
//
// Die Liste und der Excel-Export müssen dieselbe Menge treffen. Zwei
// Abfragen, die fast gleich aussehen, driften auseinander: Man setzt
// einen Filter auf der Seite und vergisst ihn im Export, und dann steht
// in der Datei etwas anderes als auf dem Bildschirm – ohne dass es
// jemandem auffällt, weil beide für sich plausibel sind.

export type Kundenfilter = {
  q?: string;
  nur?: string;
  filter: Record<string, Filterzustand>;
};

export function kundenfilterAus(params: Record<string, string | undefined>): Kundenfilter {
  return { q: params.q, nur: params.nur, filter: filterAus(params) };
}

/** Welche Spalten sich filtern lassen: die mit genau einem Datenbankfeld. */
export function filterbareSpalten() {
  return KUNDEN_SPALTEN.filter((s) => s.feld);
}

/**
 * Baut die Abfrage. `spalten` ist die Auswahlliste für select().
 *
 * „ohne Wert" meint null ODER leer – nicht nur null. Ein Feld, das
 * jemand geleert hat, enthält in Postgres einen leeren String; wer
 * „alle ohne E-Mail" anschreiben will, erwischt ihn sonst nicht.
 *
 * Was „leer" ist, hängt vom Typ ab: bei einer Zahl ist es 0, nicht der
 * leere String. `<> ''` auf einer Zahlenspalte weist Postgres sogar ab
 * – geprüft am 02.01.2027, und zwar bevor es jemand in der Maske
 * gefunden hat.
 */
export function baueKundenabfrage(
  supabase: SupabaseClient,
  spalten: string,
  f: Kundenfilter,
  zaehlen?: { count: "exact"; head: boolean }
) {
  let query = zaehlen
    ? supabase.from("kunden").select(spalten, zaehlen)
    : supabase.from("kunden").select(spalten);

  // Die Liste IST das Adressbuch: Sie hält Kunden UND Adressen ohne
  // Kundenrolle – Eigentümer, Architekten, Ämter. Der Filter macht aus
  // einer Liste drei Sichten, ohne die Daten zu trennen (0083).
  if (f.nur === "kunden") query = query.eq("ist_kunde", true);
  if (f.nur === "adressen") query = query.eq("ist_kunde", false);

  if (f.q) {
    query = query.or(
      `name.ilike.%${f.q}%,vorname.ilike.%${f.q}%,ort.ilike.%${f.q}%,adress_schluessel.ilike.%${f.q}%`
    );
  }

  for (const [key, zustand] of Object.entries(f.filter)) {
    const spalte = KUNDEN_SPALTEN.find((s) => s.key === key);
    if (!spalte?.feld) continue;
    const typ = spalte.feldTyp ?? "text";
    if (typ === "ja_nein") {
      query = query.eq(spalte.feld, zustand === "mit");
    } else if (typ === "zahl") {
      query =
        zustand === "mit"
          ? query.not(spalte.feld, "is", null).neq(spalte.feld, 0)
          : query.or(`${spalte.feld}.is.null,${spalte.feld}.eq.0`);
    } else {
      query =
        zustand === "mit"
          ? query.not(spalte.feld, "is", null).neq(spalte.feld, "")
          : query.or(`${spalte.feld}.is.null,${spalte.feld}.eq.`);
    }
  }

  return query;
}

/** Die Filter als Teil einer Adresse, damit Links sie mitnehmen. */
export function filterParams(f: Kundenfilter): Record<string, string | undefined> {
  const p: Record<string, string | undefined> = { q: f.q, nur: f.nur };
  for (const [key, zustand] of Object.entries(f.filter)) p[`f_${key}`] = zustand;
  return p;
}
