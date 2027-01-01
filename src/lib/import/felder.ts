// Welche Felder ein Import füllen kann – und woran eine Spalte der
// Datei erkannt wird.
//
// Die Liste steht im Code und nicht in der Datenbank: Sie ändert sich
// mit der Anwendung, nicht mit den Daten eines Betriebs. Eine Tabelle
// dafür wäre ein zweiter Ort, an dem ein neues Feld nachgetragen werden
// müsste – und der zweite Ort ist der, den man vergisst.

export type FeldTyp = "text" | "zahl" | "ja_nein";

export type Importfeld = {
  /** Spalte in der Datenbank. */
  schluessel: string;
  /** Beschriftung im Zuordnungsfenster. */
  label: string;
  pflicht?: boolean;
  typ: FeldTyp;
  hinweis?: string;
  /**
   * Schreibweisen, unter denen diese Spalte in fremden Dateien auftaucht.
   * Dienen nur dem Vorschlag beim Öffnen der Datei – die Zuordnung trifft
   * am Ende immer der Anwender.
   */
  aliasse: string[];
};

export type ImportZiel = {
  schluessel: string;
  titel: string;
  erklaerung: string;
  felder: Importfeld[];
};

export const ZIELE: Record<string, ImportZiel> = {
  adressen: {
    schluessel: "adressen",
    titel: "Adressen",
    erklaerung:
      "Kunden und Geschäftspartner. Eine Zeile je Adresse; kommt dieselbe " +
      "Adresse in der Datei mehrfach vor, wird sie einmal angelegt.",
    felder: [
      {
        schluessel: "adress_schluessel",
        label: "Externer Adress-Schlüssel",
        typ: "text",
        hinweis:
          "Im Regelfall NICHT zuordnen: ArcoTime vergibt dann selbst eine " +
          "fortlaufende Nummer ab 10001, die ins Buchhaltungssystem " +
          "zurückgeschrieben wird. Nur zuordnen, wer die Nummern des alten " +
          "Systems behalten will – sie müssen dann eindeutig sein.",
        // Absichtlich leer: Eine Spalte „Adress-Schlüssel“ in der Datei
        // soll NICHT von selbst übernommen werden. Sie trägt die Nummer
        // des abgebenden Systems, und die hier einzuschleppen ist eine
        // Entscheidung, keine Voreinstellung.
        aliasse: [],
      },
      {
        schluessel: "name",
        label: "Name / Firma",
        pflicht: true,
        typ: "text",
        hinweis: "Pflichtfeld. Nachname oder Firmenname.",
        aliasse: ["name", "nachname", "firma", "firmenname", "bezeichnung", "kunde", "kundenname"],
      },
      {
        schluessel: "vorname",
        label: "Vorname",
        typ: "text",
        aliasse: ["vorname", "first name", "firstname"],
      },
      {
        schluessel: "anrede",
        label: "Anrede",
        typ: "text",
        aliasse: ["anrede", "titel", "salutation"],
      },
      {
        schluessel: "adresse_zusatz",
        label: "Zuhanden / Adresszusatz",
        typ: "text",
        // „Adresse2" und nicht „Adresse1": In den Exportdateien, die wir
        // gesehen haben, steht die Strasse in Adresse1 und der Zusatz
        // darunter. ArcoTimes eigener Export beschriftet die Spalte
        // „Zuhanden/Adresse 1" – die wird über „zuhanden" erkannt.
        aliasse: [
          "zuhanden",
          "zuhanden/adresse 1",
          "adresszusatz",
          "adresse zusatz",
          "zusatz",
          "adresse2",
          "adresse 2",
          "c/o",
        ],
      },
      {
        schluessel: "strasse",
        label: "Strasse und Nummer",
        typ: "text",
        hinweis:
          "Eine Spalte genügt. Die Hausnummer am Ende wird automatisch " +
          "abgetrennt (\u201eBaselmattweg 45\u201c \u2192 Strasse + Nr.).",
        aliasse: ["strasse", "str", "street", "adresse1", "adresse 1", "adresse"],
      },
      {
        schluessel: "hausnummer",
        label: "Nr. (eigene Spalte)",
        typ: "text",
        hinweis: "Nur zuordnen, wenn die Datei die Hausnummer getrennt führt.",
        aliasse: ["hausnummer", "nr", "nr.", "hausnr", "hausnr.", "nummer"],
      },
      {
        schluessel: "postfach",
        label: "Postfach",
        typ: "text",
        aliasse: ["postfach", "postfach/adresse3", "adresse3", "adresse 3", "pf"],
      },
      {
        schluessel: "plz_ort",
        label: "PLZ und Ort (eine Spalte)",
        typ: "text",
        hinweis:
          "Nur zuordnen, wenn beides in derselben Spalte steht, etwa " +
          "„4123 Allschwil“. Die führende Zahl wird als PLZ genommen, der " +
          "Rest als Ort. Dann die Felder PLZ und Ort darunter leer lassen.",
        // Kein Alias: Eine Spalte heisst fast nie „PLZ und Ort", und eine
        // Spalte „PLZ" darf auf keinen Fall hier landen – sonst stünde
        // die Postleitzahl im Ortsfeld.
        aliasse: [],
      },
      {
        schluessel: "plz",
        label: "PLZ",
        typ: "text",
        aliasse: ["plz", "postleitzahl", "zip", "plz ", "npa"],
      },
      {
        schluessel: "ort",
        label: "Ort",
        typ: "text",
        aliasse: ["ort", "stadt", "city", "wohnort", "lokalitaet"],
      },
      {
        schluessel: "land",
        label: "Land",
        typ: "text",
        hinweis: "Ohne Zuordnung: CH.",
        aliasse: ["land", "country", "staat"],
      },
      {
        schluessel: "email",
        label: "E-Mail",
        typ: "text",
        aliasse: ["e-mail", "email", "mail", "e mail", "mailadresse", "e-mailadresse"],
      },
      {
        schluessel: "telefon",
        label: "Telefon",
        typ: "text",
        aliasse: ["telefon", "tel", "tel.", "telefon 1", "telefon1", "phone", "natel", "mobile"],
      },
      {
        schluessel: "waehrung",
        label: "Währung",
        typ: "text",
        hinweis: "Ohne Zuordnung: CHF.",
        aliasse: ["waehrung", "währung", "currency", "wkz"],
      },
      {
        schluessel: "zahlungskondition_tage",
        label: "Zahlungsfrist (Tage)",
        typ: "zahl",
        hinweis: "Ohne Zuordnung: 30.",
        aliasse: ["zahlungskondition", "kondition", "zahlungsfrist", "zahlungsziel", "tage", "valuta"],
      },
      {
        schluessel: "standard_rabatt_prozent",
        label: "Standardrabatt (%)",
        typ: "zahl",
        hinweis: "Ohne Zuordnung: 0.",
        aliasse: ["rabatt", "rabatt in prozent", "standardrabatt", "rabatt %", "skonto"],
      },
      {
        schluessel: "ist_kunde",
        label: "Ist Kunde",
        typ: "ja_nein",
        hinweis:
          "Ohne Zuordnung: ja. Ein Eintrag ohne Häkchen bleibt im Adressbuch, " +
          "erscheint aber nicht in der Auswahl eines Auftrags.",
        aliasse: ["ist kunde", "kunde", "ist_kunde", "kundenrolle"],
      },
      {
        schluessel: "notizen",
        label: "Notizen",
        typ: "text",
        aliasse: ["notiz", "notizen", "bemerkung", "bemerkungen", "kommentar"],
      },
    ],
  },
};

export function zielOder404(schluessel: string): ImportZiel {
  const ziel = ZIELE[schluessel];
  if (!ziel) throw new Error(`Unbekanntes Importziel: ${schluessel}`);
  return ziel;
}

// ---------------------------------------------------------------------
// Vorschlag beim Öffnen einer Datei
// ---------------------------------------------------------------------
// Ein Vorschlag, keine Entscheidung: Er spart bei einer Comatic-Datei
// fünfzehn Klicks und steht danach sichtbar im Fenster, wo ihn jeder
// korrigieren kann. Deshalb darf er auch danebenliegen – nur still
// danebenliegen darf er nicht.

/** Klein, ohne Akzente, ohne Satz- und Leerzeichen. */
export function normalisiereSpalte(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Ordnet jedem Feld die am besten passende Spalte der Datei zu.
 * Jede Spalte wird höchstens einmal vergeben – zwei Felder aus derselben
 * Spalte zu füllen ist fast immer ein Irrtum.
 */
export function schlageZuordnungVor(
  ziel: ImportZiel,
  spalten: string[]
): Record<string, string> {
  const vergeben = new Set<string>();
  const zuordnung: Record<string, string> = {};

  // Zwei Durchgänge: Erst die genauen Treffer, dann die ungefähren.
  // Sonst schnappt "Adresse 1" dem Feld "Strasse" die Spalte weg, bevor
  // "Zuhanden/Adresse 1" überhaupt an die Reihe kommt.
  for (const genau of [true, false]) {
    for (const feld of ziel.felder) {
      if (zuordnung[feld.schluessel]) continue;

      const treffer = spalten.find((spalte) => {
        if (vergeben.has(spalte)) return false;
        const s = normalisiereSpalte(spalte);
        if (!s) return false;
        return feld.aliasse.some((alias) => {
          const a = normalisiereSpalte(alias);
          if (!a) return false;
          // Ungefähr heisst: Der Spaltenname FÄNGT MIT dem Alias an –
          // „Telefon 1" mit „telefon", „E-Mail Adresse" mit „email".
          //
          // Nicht „steckt irgendwo drin": Damit fiele „Vorname" unter den
          // Alias „name" und der Vorschlag trüge den Vornamen ins Feld
          // Name. Und nicht umgekehrt („Alias enthält Spalte"), sonst
          // zieht der Alias „zuhanden/adresse 1" die Spalte „Adresse1"
          // zu sich und die Strasse landet im Zusatzfeld.
          //
          // Erst ab drei Zeichen, sonst fängt „nr" alles ab, was mit
          // „Nr…" beginnt, ohne es zu sein.
          return genau ? s === a : a.length >= 3 && s.startsWith(a);
        });
      });

      if (treffer) {
        zuordnung[feld.schluessel] = treffer;
        vergeben.add(treffer);
      }
    }
  }

  return zuordnung;
}
