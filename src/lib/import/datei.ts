import ExcelJS from "exceljs";

// Eine Importdatei in Überschriften und Zeilen zerlegen – Excel oder CSV.
//
// Gelesen wird auf dem Server und nicht im Browser: Eine Excel-Datei im
// Browser zu zerlegen hiesse, eine halbe Megabyte Bibliothek an jeden
// Anwender auszuliefern, der die Maske nur aufschlägt. Die Datei wird
// zweimal hochgeladen – einmal zum Zuordnen, einmal zum Importieren.
// Das ist billiger, als Tausende geparster Zeilen durch den Browser und
// wieder zurück zu schicken.

export const MAX_DATEIGROESSE = 10 * 1024 * 1024; // 10 MB
export const MAX_ZEILEN = 10_000;

export type Importdatei = {
  spalten: string[];
  zeilen: string[][];
  /** Zeilen, die nach der Obergrenze weggelassen wurden. */
  abgeschnitten: number;
};

export class ImportFehler extends Error {}

/** Zellwert aus ExcelJS als Text – ohne [object Object] in der Vorschau. */
function alsText(wert: ExcelJS.CellValue): string {
  if (wert === null || wert === undefined) return "";
  if (typeof wert === "string") return wert.trim();
  if (typeof wert === "number") return String(wert);
  if (typeof wert === "boolean") return wert ? "ja" : "nein";
  if (wert instanceof Date) {
    // Reines Kalenderdatum in ISO – kommt bei Adressen kaum vor, aber
    // eine Zeitzonenverschiebung in der Vorschau wäre trotzdem falsch.
    return `${wert.getUTCFullYear()}-${String(wert.getUTCMonth() + 1).padStart(2, "0")}-${String(
      wert.getUTCDate()
    ).padStart(2, "0")}`;
  }
  if (typeof wert === "object") {
    const o = wert as unknown as Record<string, unknown>;
    if (Array.isArray(o.richText)) {
      return (o.richText as { text?: string }[]).map((t) => t.text ?? "").join("").trim();
    }
    if ("result" in o) return alsText(o.result as ExcelJS.CellValue);
    if ("text" in o) return String(o.text ?? "").trim();
    if ("hyperlink" in o) return String(o.hyperlink ?? "").trim();
  }
  return String(wert).trim();
}

// ---------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------

/**
 * Trennzeichen raten: gezählt wird nur ausserhalb von Anführungszeichen,
 * sonst gewinnt das Komma in "Muster, Hans" gegen das Semikolon, das die
 * Spalten trennt.
 */
function rateTrennzeichen(text: string): string {
  const kopf = text.split(/\r?\n/).slice(0, 5).join("\n");
  let beste = ";";
  let meiste = -1;

  for (const kandidat of [";", ",", "\t", "|"]) {
    let zaehler = 0;
    let inAnfuehrung = false;
    for (let i = 0; i < kopf.length; i++) {
      const z = kopf[i];
      if (z === '"') inAnfuehrung = !inAnfuehrung;
      else if (!inAnfuehrung && z === kandidat) zaehler++;
    }
    if (zaehler > meiste) {
      meiste = zaehler;
      beste = kandidat;
    }
  }
  return beste;
}

function leseCsv(text: string): string[][] {
  // BOM weg, sonst heisst die erste Spalte "\uFEFFAdress-Schlüssel" und
  // die Zuordnung findet sie nie.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const trenner = rateTrennzeichen(text);

  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let feld = "";
  let inAnfuehrung = false;

  for (let i = 0; i < text.length; i++) {
    const z = text[i];

    if (inAnfuehrung) {
      if (z === '"') {
        if (text[i + 1] === '"') {
          feld += '"';
          i++;
        } else {
          inAnfuehrung = false;
        }
      } else {
        feld += z;
      }
      continue;
    }

    if (z === '"') {
      inAnfuehrung = true;
    } else if (z === trenner) {
      zeile.push(feld.trim());
      feld = "";
    } else if (z === "\n" || z === "\r") {
      // \r\n ist ein Umbruch, nicht zwei.
      if (z === "\r" && text[i + 1] === "\n") i++;
      zeile.push(feld.trim());
      feld = "";
      zeilen.push(zeile);
      zeile = [];
    } else {
      feld += z;
    }
  }

  if (feld !== "" || zeile.length > 0) {
    zeile.push(feld.trim());
    zeilen.push(zeile);
  }

  return zeilen;
}

/**
 * Text aus den Rohbytes. Erst UTF-8; stehen darin Ersetzungszeichen,
 * war es eine Windows-Datei (cp1252) – dann noch einmal. Ohne das kommt
 * "Z�rich" in der Datenbank an, und das merkt erst der Kunde im Brief.
 */
function dekodiere(bytes: Buffer): string {
  const utf8 = bytes.toString("utf8");
  if (!utf8.includes("\uFFFD")) return utf8;
  return bytes.toString("latin1");
}

// ---------------------------------------------------------------------
// Einstieg
// ---------------------------------------------------------------------

export async function leseImportdatei(datei: File): Promise<Importdatei> {
  if (datei.size === 0) {
    throw new ImportFehler("Die Datei ist leer.");
  }
  if (datei.size > MAX_DATEIGROESSE) {
    throw new ImportFehler(
      `Die Datei ist zu gross (${Math.round(datei.size / 1024 / 1024)} MB, erlaubt sind 10 MB). ` +
        "Bei so vielen Adressen bitte in mehreren Dateien importieren."
    );
  }

  const endung = (datei.name.split(".").pop() ?? "").toLowerCase();
  const bytes = Buffer.from(await datei.arrayBuffer());

  let roh: string[][];

  if (endung === "csv" || endung === "txt") {
    roh = leseCsv(dekodiere(bytes));
  } else if (endung === "xlsx" || endung === "xlsm") {
    const mappe = new ExcelJS.Workbook();
    try {
      await mappe.xlsx.load(bytes as unknown as ArrayBuffer);
    } catch {
      throw new ImportFehler(
        "Die Datei liess sich nicht als Excel-Arbeitsmappe öffnen. " +
          "Bei einer alten .xls-Datei in Excel einmal als .xlsx oder CSV speichern."
      );
    }
    const blatt = mappe.worksheets[0];
    if (!blatt) throw new ImportFehler("Die Arbeitsmappe enthält kein Tabellenblatt.");

    // Über die tatsächliche Spaltenzahl laufen statt über row.values:
    // Eine leere Zelle am Zeilenanfang würde sonst fehlen und alles
    // Nachfolgende um eine Spalte verschieben.
    const breite = blatt.actualColumnCount || blatt.columnCount || 0;
    roh = [];
    blatt.eachRow({ includeEmpty: false }, (zeile) => {
      const werte: string[] = [];
      for (let s = 1; s <= breite; s++) werte.push(alsText(zeile.getCell(s).value));
      roh.push(werte);
    });
  } else {
    throw new ImportFehler(
      `Das Format „.${endung}“ wird nicht gelesen. Erlaubt sind .xlsx, .xlsm und .csv. ` +
        "Eine .xls-Datei lässt sich in Excel über „Speichern unter“ umwandeln."
    );
  }

  // Führende Leerzeilen überspringen – exportierte Dateien tragen oft
  // einen Titel oder eine Leerzeile vor der Überschriftenzeile.
  while (roh.length > 0 && roh[0].every((z) => z === "")) roh.shift();
  if (roh.length === 0) {
    throw new ImportFehler("Die Datei enthält keine Daten.");
  }

  const kopf = roh[0];
  // Hintere Leerspalten abschneiden, vordere nicht: Eine leere Spalte
  // mitten drin trägt vielleicht Daten und braucht einen Namen.
  let breite = kopf.length;
  while (breite > 0 && kopf[breite - 1] === "") breite--;
  if (breite === 0) {
    throw new ImportFehler(
      "In der ersten Zeile steht keine einzige Überschrift. Der Import erwartet " +
        "die Feldnamen in Zeile 1."
    );
  }

  const spalten: string[] = [];
  for (let i = 0; i < breite; i++) {
    const name = kopf[i] || `Spalte ${i + 1}`;
    // Zweimal dieselbe Überschrift kommt vor. Die Zuordnung spricht
    // Spalten über ihren Namen an, also muss er eindeutig sein.
    spalten.push(spalten.includes(name) ? `${name} (${i + 1})` : name);
  }

  const alleZeilen = roh
    .slice(1)
    .map((z) => {
      const gefuellt = [...z];
      while (gefuellt.length < breite) gefuellt.push("");
      return gefuellt.slice(0, breite);
    })
    .filter((z) => z.some((w) => w !== ""));

  return {
    spalten,
    zeilen: alleZeilen.slice(0, MAX_ZEILEN),
    abgeschnitten: Math.max(0, alleZeilen.length - MAX_ZEILEN),
  };
}
