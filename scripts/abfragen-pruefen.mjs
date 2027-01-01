/**
 * Findet Lesezugriffe, die mehr als 1000 Zeilen treffen könnten.
 *
 * Aufruf:
 *   node --env-file=.env.local scripts/abfragen-pruefen.mjs
 *   node scripts/abfragen-pruefen.mjs --ohne-datenbank
 *
 * Warum es das braucht: PostgREST gibt höchstens 1000 Zeilen heraus –
 * lautlos und nicht aufhebbar (gemessen am 26.12.2026: `limit(5000)` und
 * `range(0, 4999)` lieferten bei 20'880 vorhandenen Zeilen beide exakt
 * 1000). Wer die Zeilen danach summiert, bekommt eine zu kleine Zahl, der
 * man nichts ansieht. Drei solche Stellen sind am 26.12.2026 aufgefallen:
 * der Export zum Treuhänder, das Zeitkonto und die Auswertungen. Beim
 * Zeitkonto fehlten 38.5 Stunden im Saldo einer Person, bei den
 * Auswertungen 43 Prozent des Umsatzes.
 *
 * Gefunden hat sie nicht dieses Skript, sondern eine Lastmessung. Genau
 * deshalb gibt es das Skript: Die nächste solche Stelle soll nicht wieder
 * vom Zufall abhängen.
 *
 * Grundsatz: Im Zweifel melden. Eine Kette, die das Skript nicht sicher
 * einordnen kann, wird als "unklar" gemeldet und nicht stillschweigend
 * durchgewunken – eine Prüfung, die still nichts findet, ist schlimmer
 * als keine.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname;
const QUELLE = join(WURZEL, "src");
const OHNE_DB = process.argv.includes("--ohne-datenbank");

// Was eine Abfrage begrenzt. .single()/.maybeSingle() liefern eine Zeile,
// head:true zählt nur, .limit()/.range() sagen ausdrücklich wie viele.
const BEGRENZER = [
  { muster: /\.limit\s*\(/, name: "limit()" },
  { muster: /\.range\s*\(/, name: "range()" },
  { muster: /\.single\s*\(/, name: "single()" },
  { muster: /\.maybeSingle\s*\(/, name: "maybeSingle()" },
  { muster: /head:\s*true/, name: "head:true" },
  { muster: /alleZeilen\s*</, name: "alleZeilen()" },
];

/**
 * Blendet Kommentare aus, ohne Längen oder Zeilen zu verändern.
 *
 * Nötig, weil der Klammerzähler unten sonst über ein Komma IM KOMMENTAR
 * stolpert und die Kette dort für beendet hält – ein begrenzendes
 * .range() danach sieht er dann nicht mehr und meldet Fehlalarm.
 * Längengleich ersetzen heisst: Zeilennummern bleiben richtig.
 */
function ohneKommentare(text) {
  return text
    .replace(/\/\/[^\n]*/g, (t) => " ".repeat(t.length))
    .replace(/\/\*[\s\S]*?\*\//g, (t) => t.replace(/[^\n]/g, " "));
}

function dateien(ordner) {
  const gefunden = [];
  for (const name of readdirSync(ordner)) {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) gefunden.push(...dateien(pfad));
    else if (/\.tsx?$/.test(name)) gefunden.push(pfad);
  }
  return gefunden;
}

/**
 * Nimmt den Ausdruck ab einer Position mit, bis er zu Ende ist.
 *
 * Gezählt werden Klammern jeder Art. Zu Ende ist er beim ersten `;` oder
 * `,` auf der Ausgangstiefe, oder sobald die Tiefe darunter fällt – dann
 * sind wir aus dem umgebenden Ausdruck heraus (so enden die Einträge in
 * einem Promise.all-Array).
 */
function ausdruckAb(text, start) {
  let tiefe = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "[" || c === "{") tiefe++;
    else if (c === ")" || c === "]" || c === "}") {
      tiefe--;
      if (tiefe < 0) return text.slice(start, i);
    } else if ((c === ";" || c === ",") && tiefe === 0) {
      return text.slice(start, i);
    }
  }
  return text.slice(start, start + 1500);
}

const treffer = [];
let ketten = 0;

for (const pfad of dateien(QUELLE)) {
  const rel = relative(WURZEL, pfad);
  const roh = readFileSync(pfad, "utf8");
  // Gesucht wird im Text ohne Kommentare; gemeldet wird gegen den rohen
  // Text, dessen Zeilen unverändert sind.
  const inhalt = ohneKommentare(roh);

  const regex = /\.from\(\s*["'`]([a-z_]+)["'`]\s*\)/g;
  let m;
  while ((m = regex.exec(inhalt))) {
    const tabelle = m[1];
    const kette = ausdruckAb(inhalt, m.index);

    // Schreibende Ketten sind nicht betroffen: insert, update, delete und
    // upsert geben nur zurück, was sie selbst angefasst haben.
    if (/\.(insert|update|upsert|delete)\s*\(/.test(kette)) continue;
    if (!/\.select\s*\(/.test(kette)) continue;

    ketten++;

    // Ausdrückliche Freigabe mit Begründung, wie beim Zeitzonen-Prüfer:
    // Manche Abfragen sind durch ihren Filter begrenzt (ein Rapport, ein
    // Tag, eine Person) und brauchen kein limit. Das sagt, wer es weiss –
    // geraten wird nicht.
    const zeileVorher = roh.slice(0, m.index).split("\n").slice(-3).join("\n");
    if (/abfrage-ok:/.test(zeileVorher) || /abfrage-ok:/.test(kette.split("\n")[0] ?? "")) continue;

    // Wird die Abfrage einer Variablen zugewiesen und erst später
    // begrenzt? Das Muster ist verbreitet, weil Filter von Parametern
    // abhängen:
    //     let query = supabase.from("x").select("*");
    //     if (filter) query = query.eq(...);
    //     return query.range(von, bis);
    // Dann steht der Begrenzer nicht in derselben Kette.
    let suchraum = kette;
    const davor = inhalt.slice(Math.max(0, m.index - 120), m.index);
    // [\w$.\s]* erlaubt den Zeilenumbruch zwischen `= supabase` und
    // `.from(...)`, der beim Formatieren entsteht.
    const zuweisung = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?[\w$.\s]*$/.exec(davor);
    if (zuweisung) {
      const name = zuweisung[1];
      // Der Rest der Funktion, grob: bis zur nächsten Zeile, die auf
      // Spaltenebene null beginnt und nicht mehr zur Variablen gehört.
      // Nicht nur die Zeilen mit der Variablen: Der Begrenzer steht oft
      // eine Zeile tiefer, etwa
      //     return query
      //       .order("id")
      //       .range(von, bis);
      // Deshalb je Fundstelle auch die nächsten Zeilen mitnehmen.
      const zeilenRest = inhalt.slice(m.index, m.index + 3000).split("\n");
      const wort = new RegExp(`\\b${name}\\b`);
      const mitgenommen = new Set();
      zeilenRest.forEach((z, i) => {
        if (wort.test(z)) for (let k = i; k <= i + 6 && k < zeilenRest.length; k++) mitgenommen.add(k);
      });
      suchraum = kette + "\n" + [...mitgenommen].map((i) => zeilenRest[i]).join("\n");
    }

    const begrenzt = BEGRENZER.find((b) => b.muster.test(suchraum));
    if (begrenzt) continue;

    const zeile = inhalt.slice(0, m.index).split("\n").length;
    const abgeschnitten = kette.length >= 1500;
    treffer.push({ rel, zeile, tabelle, unklar: abgeschnitten });
  }
}

// Eine Datei kann dieselbe Tabelle mehrfach unbegrenzt lesen – das ist
// jedes Mal eine eigene Fundstelle, aber für die Ausgabe nach Tabelle
// gebündelt.
const jeTabelle = new Map();
for (const t of treffer) {
  if (!jeTabelle.has(t.tabelle)) jeTabelle.set(t.tabelle, []);
  jeTabelle.get(t.tabelle).push(t);
}

// --- Zeilenzahlen aus der Datenbank -----------------------------------
// Keine Handliste "das wächst, das nicht": Gefragt wird, wie viele Zeilen
// wirklich drinstehen. Eine Tabelle mit 25 Zeilen ist kein Risiko, auch
// wenn sie unbegrenzt gelesen wird.
let zahlen = null;
let fehlend = [];
if (!OHNE_DB) {
  const { createClient } = await import("@supabase/supabase-js");
  const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !DIENST) {
    console.error("Ohne NEXT_PUBLIC_SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY: --ohne-datenbank nutzen.");
    process.exit(1);
  }
  const db = createClient(URL, DIENST, { auth: { persistSession: false } });
  zahlen = new Map();
  fehlend = [];
  // Jede im Code benutzte Tabelle wird gegen die Datenbank gehalten – das
  // ist die zweite Frage dieses Prüfers, und sie hat sich sofort bezahlt:
  // Migration 0079 hat rapport_beteiligte in rapport_mitarbeiter
  // umbenannt, der Code zog an 13 Stellen nicht mit. Gemerkt hat es
  // niemand, weil eine fehlgeschlagene Abfrage in einem Promise.all
  // `{ data: null }` liefert statt zu werfen: Die Team-Anzeige am Rapport
  // war vier Monate lang einfach leer.
  //
  // Geprüft wird mit einer echten Abfrage, nicht mit dem Katalog: Was
  // PostgREST nicht kennt, nützt dem Code nichts – auch wenn es in
  // pg_class steht.
  for (const tabelle of jeTabelle.keys()) {
    const { count, error } = await db.from(tabelle).select("*", { count: "exact", head: true });
    if (error) {
      fehlend.push({ tabelle, grund: error.message });
      zahlen.set(tabelle, null);
    } else {
      zahlen.set(tabelle, count);
    }
  }
}

// --- Ausgabe ----------------------------------------------------------
const GRENZE = 1000;
const sortiert = [...jeTabelle.entries()].sort((a, b) => {
  const za = zahlen?.get(a[0]) ?? -1;
  const zb = zahlen?.get(b[0]) ?? -1;
  return zb - za;
});

let dringend = 0;
let unklar = 0;

console.log(`${ketten} Lesezugriffe geprüft, ${treffer.length} ohne Begrenzung.\n`);

if (fehlend.length) {
  console.log("TABELLEN, DIE ES NICHT GIBT – diese Abfragen scheitern bei jedem Aufruf:\n");
  for (const f of fehlend) {
    console.log(`   ${f.tabelle}`);
    for (const s of jeTabelle.get(f.tabelle) ?? []) console.log(`      ${s.rel}:${s.zeile}`);
    console.log(`      ${f.grund}`);
  }
  console.log();
}

for (const [tabelle, stellen] of sortiert) {
  const anzahl = zahlen?.get(tabelle);
  const bewertung =
    anzahl == null
      ? "Zeilenzahl unbekannt"
      : anzahl >= GRENZE
        ? `${anzahl} Zeilen – ÜBER DER GRENZE`
        : anzahl >= GRENZE / 2
          ? `${anzahl} Zeilen – nahe der Grenze`
          : `${anzahl} Zeilen`;

  const ernst = anzahl == null || anzahl >= GRENZE / 2;
  if (ernst) dringend += stellen.length;

  console.log(`${ernst ? "!!" : "  "} ${tabelle.padEnd(24)} ${bewertung}`);
  for (const s of stellen) {
    if (s.unklar) unklar++;
    console.log(`      ${s.rel}:${s.zeile}${s.unklar ? "   (Kette zu lang – von Hand ansehen)" : ""}`);
  }
}

console.log(
  `\n${dringend} Fundstelle(n) an Tabellen, die die Grenze erreichen oder erreichen können.`
);

// Und der Satz, ohne den die Null oben falsch gelesen wird.
//
// Gelernt am 02.01.2027: Die Adressliste /kunden las `kunden` ohne
// Grenze und stand hier trotzdem als unbedenklich – weil in BEIDEN
// Mandanten zusammen 39 Adressen stehen. Für einen Betrieb mit 10'000
// Adressen wäre die Liste bei 1000 abgeschnitten gewesen, lautlos.
//
// Die Zeilenzahl von heute ist in einem laufenden System kein Mass für
// morgen. Der Prüfer kann das nicht wissen; er kann es nur sagen,
// statt „0" zu melden und damit Entwarnung zu geben, die er nicht
// geben darf.
if (treffer.length > dringend) {
  console.log(
    `${treffer.length - dringend} weitere stehen an Tabellen, die HEUTE klein sind.\n` +
      `Das ist kein Freibrief: Die Zeilenzahl von heute sagt nichts über den\n` +
      `ersten Kunden mit zehntausend Adressen. Wo eine Liste mit dem Betrieb\n` +
      `wächst, gehört eine Begrenzung oder ein Blättern hin – oder ein\n` +
      `"// abfrage-ok:" mit dem Grund, warum sie klein bleibt.`
  );
}
if (unklar) console.log(`${unklar} Kette(n) konnte das Skript nicht sicher einordnen.`);
if (fehlend.length) console.log(`${fehlend.length} Tabelle(n) aus dem Code gibt es in der Datenbank nicht.`);
process.exit(dringend > 0 || unklar > 0 || fehlend.length > 0 ? 1 : 0);
