import type { SupabaseClient } from "@supabase/supabase-js";
import { alleZeilen } from "@/lib/alle-zeilen";
import { ZIELE, type Importfeld } from "@/lib/import/felder";
import type { Importdatei } from "@/lib/import/datei";

// Aus Zeilen einer fremden Datei werden Adressen – oder eine Erklärung,
// warum nicht.
//
// Derselbe Code baut die Vorschau und führt den Import aus. Eine Vorschau,
// die anders rechnet als der Lauf danach, ist keine Vorschau, sondern ein
// zweites Programm mit demselben Namen.

/** Felder, die eine Adresse ausmachen – auch beim Zurückschreiben. */
export const ADRESS_SPALTEN = [
  "adress_schluessel",
  "anrede",
  "vorname",
  "name",
  "adresse_zusatz",
  "strasse",
  "hausnummer",
  "postfach",
  "plz",
  "ort",
  "land",
  "email",
  "telefon",
  "waehrung",
  "zahlungskondition_tage",
  "standard_rabatt_prozent",
  "ist_kunde",
  "notizen",
] as const;

export type Adresswerte = Record<string, string | number | boolean | null>;

export type VorhandeneAdresse = {
  id: string;
  name: string;
  vorname: string | null;
  plz: string | null;
  adress_schluessel: string | null;
};

export type Befund =
  | { art: "neu"; werte: Adresswerte }
  | { art: "aktualisieren"; werte: Adresswerte; treffer: VorhandeneAdresse }
  | { art: "uebersprungen"; grund: string; treffer?: VorhandeneAdresse }
  | { art: "fehler"; grund: string };

export type GeplanteZeile = {
  /** Zeilennummer in der Datei, inklusive Überschriftenzeile. */
  nummer: number;
  anzeige: string;
  befund: Befund;
};

export type Importplan = {
  zeilen: GeplanteZeile[];
  neu: number;
  aktualisieren: number;
  uebersprungen: number;
  fehler: number;
};

export type Modus = "nur_neue" | "aktualisieren";

// ---------------------------------------------------------------------
// Werte deuten
// ---------------------------------------------------------------------

/**
 * Strasse und Hausnummer trennen – dieselbe Regel wie Migration 0033,
 * damit eine importierte Adresse aussieht wie eine von Hand erfasste.
 * Der hintere Teil gilt als Nummer, wenn er mit einer Ziffer beginnt.
 * „Im Winkel“ bleibt ganz im Strassenfeld: lieber nichts kaputt machen
 * als schlau raten.
 */
export function teileStrasse(text: string): { strasse: string | null; hausnummer: string | null } {
  const roh = text.trim();
  if (!roh) return { strasse: null, hausnummer: null };

  const muster = /\s([0-9][^\s]*(?:\s*[-/]\s*[^\s]+)?)\s*$/;
  const treffer = roh.match(muster);
  if (!treffer) return { strasse: roh, hausnummer: null };

  const strasse = roh.replace(muster, "").trim();
  // Steht NUR eine Nummer da, ist es keine Strasse mit Nummer.
  if (!strasse) return { strasse: roh, hausnummer: null };
  return { strasse, hausnummer: treffer[1].trim() };
}

/** „1'250.50“, „1250,50“, „1 250.5“ – alles dieselbe Zahl. */
export function alsZahl(text: string): number | null {
  const roh = text.trim();
  if (!roh) return null;
  // Ohne eine einzige Ziffer ist es keine Zahl. Die Prüfung ist nicht
  // überflüssig: Ohne sie bliebe von „bar“ nach dem Entfernen aller
  // Nicht-Ziffern ein leerer String übrig, und Number("") ist 0. Die
  // Zahlungsfrist stünde dann auf 0 Tagen, ohne dass es jemand merkt.
  if (!/[0-9]/.test(roh)) return null;
  const bereinigt = roh
    .replace(/[’'`\s]/g, "")
    .replace(/[^0-9.,-]/g, "")
    // Steht schon ein Punkt da, ist das Komma der Tausendertrenner und
    // fliegt raus; steht keiner da, ist es der Dezimaltrenner.
    .replace(/,(?=[^,]*$)/, roh.includes(".") ? "" : ".")
    .replace(/,/g, "");
  if (bereinigt === "" || bereinigt === "-") return null;
  const zahl = Number(bereinigt);
  return Number.isFinite(zahl) ? zahl : null;
}

const JA = new Set(["ja", "j", "yes", "y", "wahr", "true", "1", "x", "aktiv"]);
const NEIN = new Set(["nein", "n", "no", "falsch", "false", "0", "", "-", "inaktiv"]);

/** Gibt null zurück, wenn der Wert nichts von beidem ist – das ist ein Fehler, keine Annahme. */
export function alsJaNein(text: string): boolean | null {
  const t = text.trim().toLowerCase();
  if (JA.has(t)) return true;
  if (NEIN.has(t)) return false;
  return null;
}

/** Vergleichsform für die Dublettensuche: klein, ohne Akzente, ohne Satzzeichen. */
export function vergleichsform(text: string | null | undefined): string {
  return (text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]/g, "");
}

/** Der Schlüssel, an dem eine Adresse wiedererkannt wird: Name, Vorname, PLZ. */
export function adressSchluesselFuerVergleich(
  name: string | null | undefined,
  vorname: string | null | undefined,
  plz: string | null | undefined
): string {
  return `${vergleichsform(name)}|${vergleichsform(vorname)}|${vergleichsform(plz)}`;
}

// ---------------------------------------------------------------------
// Eine Zeile in Feldwerte übersetzen
// ---------------------------------------------------------------------

type ZeileErgebnis = { werte: Adresswerte } | { fehler: string };

function werteAusZeile(
  zeile: string[],
  spaltenIndex: Map<string, number>,
  zuordnung: Record<string, string>,
  felder: Importfeld[]
): ZeileErgebnis {
  const lies = (feldSchluessel: string): string => {
    const spalte = zuordnung[feldSchluessel];
    if (!spalte) return "";
    const i = spaltenIndex.get(spalte);
    if (i === undefined) return "";
    return (zeile[i] ?? "").trim();
  };

  const werte: Adresswerte = {};
  const fehler: string[] = [];

  for (const feld of felder) {
    // Strasse und Hausnummer hängen zusammen – unten in einem Zug.
    if (feld.schluessel === "strasse" || feld.schluessel === "hausnummer") continue;

    const roh = lies(feld.schluessel);

    if (feld.typ === "zahl") {
      if (roh === "") continue; // Vorgabe der Datenbank gilt
      const zahl = alsZahl(roh);
      if (zahl === null) {
        fehler.push(`${feld.label}: „${roh}“ ist keine Zahl`);
        continue;
      }
      werte[feld.schluessel] = zahl;
      continue;
    }

    if (feld.typ === "ja_nein") {
      if (roh === "") continue;
      const wert = alsJaNein(roh);
      if (wert === null) {
        fehler.push(`${feld.label}: „${roh}“ ist weder ja noch nein`);
        continue;
      }
      werte[feld.schluessel] = wert;
      continue;
    }

    if (roh === "") {
      if (feld.pflicht) fehler.push(`${feld.label} fehlt`);
      continue;
    }
    werte[feld.schluessel] = roh;
  }

  // Strasse: eine Spalte wird getrennt, zwei Spalten werden übernommen.
  const strasseRoh = lies("strasse");
  const nummerRoh = lies("hausnummer");
  if (nummerRoh) {
    if (strasseRoh) werte.strasse = strasseRoh;
    werte.hausnummer = nummerRoh;
  } else if (strasseRoh) {
    const geteilt = teileStrasse(strasseRoh);
    werte.strasse = geteilt.strasse;
    if (geteilt.hausnummer) werte.hausnummer = geteilt.hausnummer;
  }

  if (!werte.name) {
    // Die Pflichtmeldung steht schon oben, wenn die Spalte zugeordnet und
    // leer war. Ist sie gar nicht zugeordnet, sagt das die Prüfung vorher.
    if (fehler.length === 0) fehler.push("Name / Firma fehlt");
  }

  if (fehler.length > 0) return { fehler: fehler.join("; ") };

  // Rabatt und Zahlungsfrist in den Grenzen halten, die die Datenbank
  // ohnehin erzwingt – sonst bricht der ganze Import an einer Zeile.
  if (typeof werte.standard_rabatt_prozent === "number") {
    const r = werte.standard_rabatt_prozent;
    if (r < 0 || r > 100) return { fehler: `Standardrabatt: ${r} % liegt nicht zwischen 0 und 100` };
  }
  if (typeof werte.zahlungskondition_tage === "number") {
    werte.zahlungskondition_tage = Math.round(werte.zahlungskondition_tage);
  }

  return { werte };
}

// ---------------------------------------------------------------------
// Bestand laden
// ---------------------------------------------------------------------

export async function ladeVorhandeneAdressen(
  supabase: SupabaseClient
): Promise<{ daten: VorhandeneAdresse[]; fehler: string | null }> {
  return alleZeilen<VorhandeneAdresse>(
    (von, bis) =>
      supabase
        .from("kunden")
        .select("id, name, vorname, plz, adress_schluessel")
        .order("id")
        .range(von, bis),
    { schluessel: (z) => z.id }
  );
}

// ---------------------------------------------------------------------
// Der Plan
// ---------------------------------------------------------------------

export function pruefeZuordnung(zuordnung: Record<string, string>): string | null {
  const felder = ZIELE.adressen.felder;
  for (const feld of felder) {
    if (feld.pflicht && !zuordnung[feld.schluessel]) {
      return `Das Pflichtfeld „${feld.label}“ ist keiner Spalte zugeordnet. Ohne Namen lässt sich keine Adresse anlegen.`;
    }
  }
  return null;
}

export function baueImportplan(
  datei: Importdatei,
  zuordnung: Record<string, string>,
  modus: Modus,
  vorhandene: VorhandeneAdresse[]
): Importplan {
  const felder = ZIELE.adressen.felder;
  const spaltenIndex = new Map(datei.spalten.map((s, i) => [s, i]));

  // Bestand einmal indexieren statt je Zeile zu suchen: Bei 500 Zeilen
  // und 800 Adressen wären das 400'000 Vergleiche.
  const nachVergleich = new Map<string, VorhandeneAdresse>();
  for (const a of vorhandene) {
    const k = adressSchluesselFuerVergleich(a.name, a.vorname, a.plz);
    if (!nachVergleich.has(k)) nachVergleich.set(k, a);
  }

  // Ist die Schlüsselspalte zugeordnet, ist SIE die Identität – dann
  // dürfen zwei „Muster AG" in 4123 zwei verschiedene Adressen sein.
  const schluesselZugeordnet = Boolean(zuordnung.adress_schluessel);
  const nachSchluessel = new Map<string, VorhandeneAdresse>();
  for (const a of vorhandene) {
    if (a.adress_schluessel) nachSchluessel.set(a.adress_schluessel.trim(), a);
  }

  const inDieserDatei = new Map<string, number>();
  const zeilen: GeplanteZeile[] = [];
  let neu = 0;
  let aktualisieren = 0;
  let uebersprungen = 0;
  let fehler = 0;

  datei.zeilen.forEach((zeile, i) => {
    const nummer = i + 2; // Zeile 1 ist die Überschrift
    const ergebnis = werteAusZeile(zeile, spaltenIndex, zuordnung, felder);

    if ("fehler" in ergebnis) {
      fehler++;
      const spalte = zuordnung.name ? spaltenIndex.get(zuordnung.name) : undefined;
      zeilen.push({
        nummer,
        anzeige: (spalte !== undefined ? zeile[spalte] : "") || `Zeile ${nummer}`,
        befund: { art: "fehler", grund: ergebnis.fehler },
      });
      return;
    }

    const werte = ergebnis.werte;
    const anzeige = [werte.vorname, werte.name].filter(Boolean).join(" ").trim() || `Zeile ${nummer}`;

    // Woran diese Zeile wiedererkannt wird: am mitgebrachten Schlüssel,
    // wenn einer zugeordnet UND gefüllt ist, sonst an Name, Vorname, PLZ.
    const mitgebracht = schluesselZugeordnet
      ? String(werte.adress_schluessel ?? "").trim()
      : "";
    const namensschluessel = adressSchluesselFuerVergleich(
      werte.name as string,
      werte.vorname as string | null,
      werte.plz as string | null
    );
    const k = mitgebracht ? `s:${mitgebracht}` : `n:${namensschluessel}`;

    // 1) Doppel INNERHALB der Datei. Der Comatic-Export hat je Auftrag
    //    eine Zeile, dieselbe Adresse steht dort vier- und fünfmal. Ohne
    //    diesen Schritt stünde sie danach viermal im Adressbuch.
    const schon = inDieserDatei.get(k);
    if (schon !== undefined) {
      // Ein doppelter SCHLÜSSEL ist etwas anderes als eine doppelte
      // Adresse: Er darf es nicht geben, und die Datenbank würde ihn
      // ohnehin abweisen. Das muss auffallen, nicht stillschweigend
      // übergangen werden.
      if (mitgebracht) {
        fehler++;
        zeilen.push({
          nummer,
          anzeige,
          befund: {
            art: "fehler",
            grund: `Der Adress-Schlüssel ${mitgebracht} steht schon in Zeile ${schon}. Er muss eindeutig sein.`,
          },
        });
        return;
      }
      uebersprungen++;
      zeilen.push({
        nummer,
        anzeige,
        befund: {
          art: "uebersprungen",
          grund: `Steht in dieser Datei schon in Zeile ${schon} – wird einmal angelegt.`,
        },
      });
      return;
    }
    inDieserDatei.set(k, nummer);

    // 2) Gibt es die Adresse schon in ArcoTime?
    const treffer = mitgebracht
      ? nachSchluessel.get(mitgebracht)
      : nachVergleich.get(namensschluessel);
    if (treffer) {
      if (modus === "aktualisieren") {
        aktualisieren++;
        zeilen.push({ nummer, anzeige, befund: { art: "aktualisieren", werte, treffer } });
      } else {
        uebersprungen++;
        zeilen.push({
          nummer,
          anzeige,
          befund: {
            art: "uebersprungen",
            grund: `Gibt es bereits (Schlüssel ${treffer.adress_schluessel ?? "—"}).`,
            treffer,
          },
        });
      }
      return;
    }

    neu++;
    zeilen.push({ nummer, anzeige, befund: { art: "neu", werte } });
  });

  return { zeilen, neu, aktualisieren, uebersprungen, fehler };
}
