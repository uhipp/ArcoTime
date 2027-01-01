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

// Die bestehende Adresse mit ALLEN Feldern, nicht nur den vier zum
// Wiedererkennen: Die Vorschau stellt Feld für Feld gegenüber, was
// dasteht und was kommen würde. Ohne die alten Werte gäbe es nichts zu
// vergleichen – und der Anwender müsste glauben statt sehen.
export type VorhandeneAdresse = Adresswerte & {
  id: string;
  name: string;
  vorname: string | null;
  plz: string | null;
  adress_schluessel: string | null;
};

/** Nur die Angaben, die eine Adresse in einer Auswahlliste erkennbar machen. */
export function alsWahl(a: VorhandeneAdresse): Wahlmoeglichkeit {
  return {
    id: a.id,
    name: a.name,
    vorname: a.vorname,
    plz: a.plz,
    ort: (a.ort as string | null) ?? null,
    adress_schluessel: a.adress_schluessel,
  };
}

/** Ein Feld, in dem sich Bestand und Datei unterscheiden. */
export type Unterschied = {
  feld: string;
  label: string;
  bisher: string;
  neu: string;
};

/**
 * Was der Anwender für EINE Zeile bestimmt hat.
 *
 * Der Modus oben ist die Vorgabe, das hier schlägt sie. „anpassen" darf
 * eine andere Adresse nennen als die automatisch gefundene – das ist
 * der Fall, in dem nur der Anwender weiss, dass zwei verschieden
 * geschriebene Namen derselbe Betrieb sind.
 */
export type Zeilenwahl = { art: "neu" | "anpassen" | "uebergehen"; zielId?: string };

/** Eine Adresse, die für diese Zeile in Frage kommt. */
export type Wahlmoeglichkeit = {
  id: string;
  name: string;
  vorname: string | null;
  plz: string | null;
  ort: string | null;
  adress_schluessel: string | null;
};

export type Befund =
  /** `hinweis`: eine ähnlich heissende Adresse gibt es schon – geprüft wird vom Anwender. */
  | {
      art: "neu";
      werte: Adresswerte;
      hinweis?: string;
      /** Bestehende Adressen, an die sich diese Zeile stattdessen hängen könnte. */
      wahlmoeglich?: Wahlmoeglichkeit[];
    }
  | {
      art: "aktualisieren";
      werte: Adresswerte;
      treffer: VorhandeneAdresse;
      hinweis?: string;
      unterschiede: Unterschied[];
      wahlmoeglich?: Wahlmoeglichkeit[];
    }
  | {
      art: "uebersprungen";
      grund: string;
      treffer?: VorhandeneAdresse;
      /** Auch beim Übergehen sichtbar: Was bliebe ungenutzt liegen? */
      unterschiede?: Unterschied[];
      wahlmoeglich?: Wahlmoeglichkeit[];
    }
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

/**
 * „4123 Allschwil" in PLZ und Ort zerlegen.
 *
 * Comatic führt beides in einer Spalte, ArcoTime in zweien. Erkannt
 * wird die führende Zahlengruppe; der Rest ist der Ort. Damit gehen
 * auch „CH-4123 Allschwil" und „4123  Allschwil" (zwei Leerzeichen).
 * Steht keine führende Zahl da, bleibt alles im Ortsfeld – lieber
 * nichts kaputt machen als schlau raten, dieselbe Regel wie bei der
 * Strasse.
 */
export function teilePlzOrt(text: string): { plz: string | null; ort: string | null } {
  const roh = text.trim();
  if (!roh) return { plz: null, ort: null };

  // Länderkürzel davor ist in Exportdateien verbreitet und gehört
  // weder in die PLZ noch in den Ort.
  const ohneLand = roh.replace(/^[A-Za-z]{1,3}\s*-\s*/, "").trim();
  const treffer = ohneLand.match(/^([0-9]{4,6})\s+(.+)$/);
  if (!treffer) {
    // Nur eine Zahl und sonst nichts: Das ist eine PLZ, kein Ort.
    if (/^[0-9]{4,6}$/.test(ohneLand)) return { plz: ohneLand, ort: null };
    return { plz: null, ort: ohneLand || null };
  }
  return { plz: treffer[1], ort: treffer[2].trim() };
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

/**
 * Vergleichsform für die Dublettensuche: klein, ohne Satz- und
 * Leerzeichen, und mit deutscher Umschrift der Umlaute.
 *
 * Die Umschrift ist der Punkt. Zwei Systeme schreiben denselben Betrieb
 * verschieden: hier mit Umlaut, dort ausgeschrieben — „Grüninger AG"
 * gegen „Grueninger AG". Würde nur der Akzent entfernt (NFD), ergäbe
 * das „gruninger" gegen „grueninger", und die Adresse würde ein zweites
 * Mal angelegt. Am 01.01.2027 ist genau das beim ersten Lauf mit echten
 * Daten passiert. Deshalb erst ä/ö/ü/ß ausschreiben, dann die übrigen
 * Akzente entfernen — damit fällt „Genève"/„Geneve" ebenfalls zusammen.
 */
export function vergleichsform(text: string | null | undefined): string {
  return (text ?? "")
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Woran eine Adresse wiedererkannt wird: an Name und Vorname.
 *
 * Die PLZ gehört BEWUSST nicht in diesen Schlüssel, sondern entscheidet
 * erst, wenn mehrere Adressen gleich heissen. Grund: Sie fehlt öfter,
 * als man denkt. Beim ersten Lauf mit echten Daten hatte ein Drittel
 * des Bestands keine — und jede davon wäre beim Import ein zweites Mal
 * angelegt worden, obwohl Name
 * und Vorname auf das Zeichen genau stimmten. Ein Feld, das auf einer
 * Seite leer ist, darf einen Treffer nicht verhindern; es darf ihn nur
 * entscheiden, wenn es etwas zu entscheiden gibt.
 */
export function adressSchluesselFuerVergleich(
  name: string | null | undefined,
  vorname: string | null | undefined
): string {
  return `${vergleichsform(name)}|${vergleichsform(vorname)}`;
}

/**
 * Ähnlich genug, um es dem Anwender zu zeigen – nicht ähnlich genug, um
 * danach zu handeln.
 *
 * Wo der Name sich unterscheidet („Muster Meisterhaft" hier, „Muster AG"
 * dort), kann und soll ArcoTime nicht raten. Aber es darf nicht so tun,
 * als gäbe es nichts: Ein stumm ein zweites Mal angelegter Kunde ist
 * genau das Problem, das dieser Import lösen soll. Also steht der
 * Verdacht in der Vorschau, und der Anwender entscheidet.
 */
export function aehnlicherName(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a))) return true;
  // Gemeinsamer Anfang von mindestens fünf Zeichen: „rewag…" gegen
  // „rewag…". Kürzer wäre Zufall – „bau" trifft jede zweite Firma.
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i >= 5;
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
    // Strasse/Hausnummer und PLZ/Ort hängen zusammen – unten in einem
    // Zug. „plz_ort" ist ausserdem kein Feld der Datenbank, sondern nur
    // eine Eingabeform; gespeichert werden seine beiden Hälften.
    if (
      feld.schluessel === "strasse" ||
      feld.schluessel === "hausnummer" ||
      feld.schluessel === "plz" ||
      feld.schluessel === "ort" ||
      feld.schluessel === "plz_ort"
    ) {
      continue;
    }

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

  // PLZ und Ort: dasselbe Muster. Die getrennten Spalten haben Vorrang,
  // falls jemand beides zuordnet – was ausdrücklicher ist, gewinnt.
  const plzRoh = lies("plz");
  const ortRoh = lies("ort");
  const plzOrtRoh = lies("plz_ort");
  if (plzRoh || ortRoh) {
    if (plzRoh) werte.plz = plzRoh;
    if (ortRoh) werte.ort = ortRoh;
  } else if (plzOrtRoh) {
    const geteilt = teilePlzOrt(plzOrtRoh);
    if (geteilt.plz) werte.plz = geteilt.plz;
    if (geteilt.ort) werte.ort = geteilt.ort;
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
        .select(["id", ...ADRESS_SPALTEN].join(", "))
        .order("id")
        .range(von, bis) as unknown as PromiseLike<{
        data: VorhandeneAdresse[] | null;
        error: { message: string } | null;
      }>,
    { schluessel: (z) => z.id }
  );
}

// ---------------------------------------------------------------------
// Der Plan
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// Was sich ändern würde
// ---------------------------------------------------------------------

/** Anzeigeform eines Werts in der Gegenüberstellung. */
function alsAnzeige(wert: unknown): string {
  if (wert === null || wert === undefined || wert === "") return "—";
  if (typeof wert === "boolean") return wert ? "ja" : "nein";
  return String(wert);
}

const FELD_LABEL: Record<string, string> = Object.fromEntries(
  ZIELE.adressen.felder.map((f) => [f.schluessel, f.label])
);

/**
 * Feld für Feld, was dasteht und was kommen würde.
 *
 * Verglichen werden nur Felder, die die Datei überhaupt mitbringt –
 * eine leere Spalte ist keine Änderung, sondern eine Nichtaussage.
 * Deshalb steht in `werte` von Anfang an nur, was gefüllt war.
 */
export function unterschiedeZu(
  bestehend: VorhandeneAdresse,
  werte: Adresswerte
): Unterschied[] {
  const liste: Unterschied[] = [];
  for (const feld of ADRESS_SPALTEN) {
    if (!(feld in werte)) continue;
    const neu = werte[feld];
    const alt = bestehend[feld] ?? null;
    // Zahlen und Text vergleichen sich über die Anzeigeform: In der
    // Datenbank steht numeric, aus der Datei kommt eine Zahl, und
    // 30 gegen "30" wäre sonst ein Unterschied, der keiner ist.
    if (alsAnzeige(alt) === alsAnzeige(neu)) continue;
    liste.push({
      feld,
      label: FELD_LABEL[feld] ?? feld,
      bisher: alsAnzeige(alt),
      neu: alsAnzeige(neu),
    });
  }
  return liste;
}

export function pruefeZuordnung(zuordnung: Record<string, string>): string | null {
  const felder = ZIELE.adressen.felder;
  for (const feld of felder) {
    if (feld.pflicht && !zuordnung[feld.schluessel]) {
      return `Das Pflichtfeld „${feld.label}“ ist keiner Spalte zugeordnet. Ohne Namen lässt sich keine Adresse anlegen.`;
    }
  }
  if (zuordnung.plz_ort && (zuordnung.plz || zuordnung.ort)) {
    return (
      "„PLZ und Ort (eine Spalte)“ ist zugeordnet und zusätzlich PLZ oder Ort " +
      "einzeln. Bitte das eine oder das andere – sonst ist nicht zu erkennen, " +
      "was gelten soll."
    );
  }
  return null;
}

export type PlanOptionen = {
  /**
   * Soll der mitgebrachte Adress-Schlüssel GESPEICHERT werden – oder
   * dient er nur dem Wiedererkennen?
   *
   * Der zweite Fall ist der Regelfall und die Vorgabe: In der
   * Buchhaltung steht die ArcoTime-Nummer als Fremdreferenz, also
   * findet der Import über sie die richtige Adresse – eine NEUE
   * Adresse soll aber ihre Nummer von ArcoTime bekommen und nicht die
   * des abgebenden Systems tragen.
   */
  schluesselSpeichern?: boolean;
  /** Entscheidungen des Anwenders je Zeilennummer. */
  wahl?: Record<number, Zeilenwahl>;
};

export function baueImportplan(
  datei: Importdatei,
  zuordnung: Record<string, string>,
  modus: Modus,
  vorhandene: VorhandeneAdresse[],
  optionen: PlanOptionen = {}
): Importplan {
  const felder = ZIELE.adressen.felder;
  const spaltenIndex = new Map(datei.spalten.map((s, i) => [s, i]));

  // Ist die Schlüsselspalte zugeordnet, ist SIE die Identität – dann
  // dürfen zwei „Muster AG" in 4123 zwei verschiedene Adressen sein.
  const wahl = optionen.wahl ?? {};
  const schluesselZugeordnet = Boolean(zuordnung.adress_schluessel);
  const nachSchluessel = new Map<string, VorhandeneAdresse>();
  for (const a of vorhandene) {
    if (a.adress_schluessel) nachSchluessel.set(a.adress_schluessel.trim(), a);
  }

  // Bestand einmal indexieren statt je Zeile zu suchen: Bei 500 Zeilen
  // und 800 Adressen wären das 400'000 Vergleiche. Mehrere Adressen
  // können gleich heissen – dann entscheidet die PLZ.
  const nachName = new Map<string, VorhandeneAdresse[]>();
  for (const a of vorhandene) {
    const k = adressSchluesselFuerVergleich(a.name, a.vorname);
    const liste = nachName.get(k);
    if (liste) liste.push(a);
    else nachName.set(k, [a]);
  }

  /** Die eine bestehende Adresse zu dieser Zeile – oder keine. */
  function sucheTreffer(
    name: string,
    vorname: string | null,
    plz: string | null
  ): { treffer?: VorhandeneAdresse; mehrdeutig?: boolean } {
    const kandidaten = nachName.get(adressSchluesselFuerVergleich(name, vorname));
    if (!kandidaten || kandidaten.length === 0) return {};
    if (kandidaten.length === 1) return { treffer: kandidaten[0] };

    // Gleich heissende Adressen: Jetzt entscheidet die PLZ – und nur
    // dann, wenn sie genau eine davon meint.
    const mitPlz = kandidaten.filter((k) => vergleichsform(k.plz) === vergleichsform(plz));
    if (mitPlz.length === 1) return { treffer: mitPlz[0] };
    return { mehrdeutig: true };
  }

  const inDieserDatei = new Map<string, number>();
  // Eine bestehende Adresse darf nur EINE Zeile der Datei bekommen.
  // Ohne das würden zwei gleich heissende Zeilen dieselbe Adresse
  // aktualisieren, und die zweite überschriebe die erste.
  const schonZugeordnet = new Map<string, number>();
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
    // wenn einer zugeordnet UND gefüllt ist, sonst an Name und Vorname.
    const mitgebracht = schluesselZugeordnet
      ? String(werte.adress_schluessel ?? "").trim()
      : "";
    // Der Schlüssel ist gelesen; ob er auch gespeichert wird, ist eine
    // zweite Frage. Ohne das Häkchen bleibt er ein Suchbegriff.
    if (!optionen.schluesselSpeichern) delete werte.adress_schluessel;

    const name = werte.name as string;
    const vorname = (werte.vorname as string | null) ?? null;
    const plz = (werte.plz as string | null) ?? null;

    // Innerhalb der Datei zählt die PLZ mit: Zwei „Muster AG" in zwei
    // Orten sind zwei Kunden, auch wenn sie gleich heissen. Gegen den
    // BESTAND gilt das nicht – dort fehlt die PLZ womöglich.
    const k = mitgebracht
      ? `s:${mitgebracht}`
      : `n:${adressSchluesselFuerVergleich(name, vorname)}|${vergleichsform(plz)}`;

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
    let treffer: VorhandeneAdresse | undefined;
    let mehrdeutig = false;
    if (mitgebracht) {
      treffer = nachSchluessel.get(mitgebracht);
    } else {
      const gefunden = sucheTreffer(name, vorname, plz);
      treffer = gefunden.treffer;
      mehrdeutig = Boolean(gefunden.mehrdeutig);
    }

    if (mehrdeutig) {
      fehler++;
      zeilen.push({
        nummer,
        anzeige,
        befund: {
          art: "fehler",
          grund:
            "Mehrere bestehende Adressen heissen gleich, und die PLZ entscheidet nicht. " +
            "Bitte die PLZ in der Datei ergänzen oder diese Adresse von Hand erfassen.",
        },
      });
      return;
    }

    // Wer nur ähnlich heisst, wird nicht automatisch genommen – aber er
    // wird genannt, damit der Anwender ihn wählen kann.
    const vglName = vergleichsform(name);
    const aehnliche = treffer
      ? []
      : vorhandene.filter((a) => aehnlicherName(vglName, vergleichsform(a.name)));

    // 3) Was soll mit der Zeile geschehen?
    //
    // Der Modus oben ist nur die VORGABE. Entschieden wird je Zeile,
    // denn ein echter Bestand ist nicht einheitlich: Die eine Adresse
    // soll angepasst werden, die nächste nicht, und bei der dritten
    // weiss nur der Anwender, dass „Muster AG" und „Muster Meisterhaft"
    // derselbe Betrieb sind. Eine einzige Einstellung für alle hiesse,
    // die Datei von Hand nachzubearbeiten, bis sie zur Einstellung
    // passt – und genau das soll der Import abnehmen.
    const gewaehlt = wahl[nummer];
    let ziel = treffer;
    let aktion: "neu" | "anpassen" | "uebergehen";

    if (gewaehlt?.art === "uebergehen") {
      aktion = "uebergehen";
    } else if (gewaehlt?.art === "anpassen") {
      const zielGewaehlt = gewaehlt.zielId
        ? vorhandene.find((a) => a.id === gewaehlt.zielId)
        : treffer;
      if (!zielGewaehlt) {
        fehler++;
        zeilen.push({
          nummer,
          anzeige,
          befund: {
            art: "fehler",
            grund:
              "Die von Hand gewählte Adresse gibt es nicht mehr – vermutlich wurde sie " +
              "inzwischen gelöscht. Bitte neu wählen.",
          },
        });
        return;
      }
      ziel = zielGewaehlt;
      aktion = "anpassen";
    } else if (gewaehlt?.art === "neu") {
      ziel = undefined;
      aktion = "neu";
    } else {
      aktion = treffer ? (modus === "aktualisieren" ? "anpassen" : "uebergehen") : "neu";
    }

    if (aktion === "uebergehen") {
      const unterschiede = ziel ? unterschiedeZu(ziel, werte) : [];
      uebersprungen++;
      zeilen.push({
        nummer,
        anzeige,
        befund: {
          art: "uebersprungen",
          // Auch beim Übergehen muss dastehen, was liegen bleibt. Sonst
          // wiegt sich der Anwender in Sicherheit, weil „gibt es
          // bereits" wie „ist schon richtig" klingt.
          grund: !ziel
            ? "Von Hand übergangen."
            : unterschiede.length > 0
              ? `Gibt es bereits (Schlüssel ${ziel.adress_schluessel ?? "—"}) – ` +
                `${unterschiede.length} ${unterschiede.length === 1 ? "Feld weicht" : "Felder weichen"} ab.`
              : `Gibt es bereits (Schlüssel ${ziel.adress_schluessel ?? "—"}) – identisch.`,
          treffer: ziel,
          unterschiede,
          wahlmoeglich: (ziel ? [ziel] : aehnliche).map(alsWahl),
        },
      });
      return;
    }

    if (aktion === "anpassen" && ziel) {
      // Eine bestehende Adresse bekommt höchstens EINE Zeile. Geprüft
      // wird das erst hier und nicht schon beim Übergehen: Wer nichts
      // schreibt, nimmt auch niemandem etwas weg.
      const belegtVon = schonZugeordnet.get(ziel.id);
      if (belegtVon !== undefined) {
        fehler++;
        zeilen.push({
          nummer,
          anzeige,
          befund: {
            art: "fehler",
            grund:
              `Soll dieselbe bestehende Adresse ändern wie Zeile ${belegtVon} ` +
              `(${ziel.name}, Schlüssel ${ziel.adress_schluessel ?? "—"}). ` +
              "Zweimal dieselbe Adresse zu ändern ginge schief.",
          },
        });
        return;
      }
      schonZugeordnet.set(ziel.id, nummer);

      const unterschiede = unterschiedeZu(ziel, werte);
      if (unterschiede.length === 0) {
        // Nichts zu tun ist nicht dasselbe wie „geändert". Sonst zählt
        // die Zusammenfassung 500 Änderungen, von denen keine eine ist.
        uebersprungen++;
        zeilen.push({
          nummer,
          anzeige,
          befund: {
            art: "uebersprungen",
            grund: `Gibt es bereits (Schlüssel ${ziel.adress_schluessel ?? "—"}) – identisch.`,
            treffer: ziel,
            unterschiede,
            wahlmoeglich: [alsWahl(ziel)],
          },
        });
        return;
      }

      aktualisieren++;
      zeilen.push({
        nummer,
        anzeige,
        befund: {
          art: "aktualisieren",
          werte,
          treffer: ziel,
          unterschiede,
          wahlmoeglich: [ziel, ...aehnliche.filter((a) => a.id !== ziel.id)].map(alsWahl),
        },
      });
      return;
    }

    // 4) Anlegen. Heisst etwas Bestehendes ähnlich, wird es genannt –
    //    raten wäre schlimmer als anlegen, schweigen auch.
    const hinweis =
      aehnliche.length > 0
        ? `Ähnlich heisst bereits: ${aehnliche
            .slice(0, 3)
            .map((a) => `${a.name} (${a.adress_schluessel ?? "—"})`)
            .join(", ")}${aehnliche.length > 3 ? " …" : ""}. Prüfen, ob es dieselbe Adresse ist.`
        : undefined;

    neu++;
    zeilen.push({
      nummer,
      anzeige,
      befund: { art: "neu", werte, hinweis, wahlmoeglich: aehnliche.map(alsWahl) },
    });
  });

  return { zeilen, neu, aktualisieren, uebersprungen, fehler };
}
