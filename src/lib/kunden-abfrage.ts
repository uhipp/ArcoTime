import type { SupabaseClient } from "@supabase/supabase-js";
import { KUNDEN_SPALTEN } from "@/lib/kunden-spalten";
import { filterAus, type Filterwahl } from "@/lib/listen-spalten";
import { bereichsende } from "@/lib/filter-bereich";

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
  filter: Filterwahl;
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

  // a) gefüllt oder leer
  for (const [key, zustand] of Object.entries(f.filter.vorhanden)) {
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

  // b) von – bis. Verglichen wird über `bereichsFeld`, wo es eines
  //    gibt: Die PLZ steht als Text da, und ein Textvergleich stellt
  //    „79576" vor „8001" (Migration 0090).
  for (const [key, bereich] of Object.entries(f.filter.bereich)) {
    const spalte = KUNDEN_SPALTEN.find((s) => s.key === key);
    const feld = spalte?.bereichsFeld ?? spalte?.feld;
    if (!feld) continue;
    // `bereichsende` hat die Enden schon beim Einlesen auf Ziffern
    // gebracht. Hier noch einmal: Eine Filterwahl kann auch von Hand
    // gebaut werden, und eine Zahl, die nicht in ein int passt, lässt
    // Postgres die ganze Abfrage abweisen.
    const von = bereichsende(bereich.von);
    const bis = bereichsende(bereich.bis);
    if (von !== null) query = query.gte(feld, Number(von));
    if (bis !== null) query = query.lte(feld, Number(bis));
  }

  // c) genau dieser Wert. Gross-/Kleinschreibung egal, damit „zürich"
  //    dasselbe findet wie „Zürich" – die Werte kommen aus einer
  //    Auswahlliste, aber eine Adresse lässt sich auch verlinken.
  for (const [key, wert] of Object.entries(f.filter.wert)) {
    const spalte = KUNDEN_SPALTEN.find((s) => s.key === key);
    if (!spalte?.feld || !wert) continue;
    query = query.ilike(spalte.feld, wert);
  }

  return query;
}

/** Die Filter als Teil einer Adresse, damit Links sie mitnehmen. */
export function filterParams(f: Kundenfilter): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.nur) p.set("nur", f.nur);
  for (const [key, zustand] of Object.entries(f.filter.vorhanden)) p.set(`f_${key}`, zustand);
  for (const [key, b] of Object.entries(f.filter.bereich)) {
    if (b.von) p.set(`fv_${key}`, b.von);
    if (b.bis) p.set(`fb_${key}`, b.bis);
  }
  for (const [key, w] of Object.entries(f.filter.wert)) p.set(`fw_${key}`, w);
  return p;
}

/** Die Ortschaften, die im Bestand wirklich vorkommen – für die Auswahl. */
export async function ladeOrte(
  supabase: SupabaseClient
): Promise<{ ort: string; anzahl: number }[]> {
  // Eigene Funktion in der Datenbank (0090), weil PostgREST kein
  // „distinct" kennt: Sonst müsste die Seite alle Ortsangaben holen und
  // im Browser zusammenfassen – bei 10'000 Adressen zehn Abfragen für
  // eine Auswahlliste.
  const { data, error } = await supabase.rpc("orte_der_organisation");
  if (error) return [];
  return (data ?? []) as { ort: string; anzahl: number }[];
}
