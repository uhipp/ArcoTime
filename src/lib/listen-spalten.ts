import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { vergleiche } from "@/lib/sortierung";
import { bereichsende } from "@/lib/filter-bereich";

// Eine Spalte einer Liste – Kopf, Zelle und Sortierwert an einem Ort.
//
// Bisher standen die drei Teile an drei Stellen der Seite: der Titel im
// <thead>, der Inhalt im <tbody>, der Sortierwert in einer Tabelle
// darüber. Wer eine Spalte hinzufügte, musste alle drei treffen – und
// die Zellen um eine verrutschen zu lassen war eine Frage der Zeit.
export type Spalte<T> = {
  // Schlüssel für Sortierung und gespeicherte Auswahl. Bleibt stabil,
  // auch wenn sich der Titel ändert.
  key: string;
  titel: string;
  // Immer sichtbar und nicht abwählbar. Gilt für die Spalte, über die
  // der Datensatz geöffnet wird – ohne sie wäre die Liste eine Sackgasse.
  fest?: boolean;
  // Standardmässig ausgeblendet. So kann der Katalog mehr anbieten, als
  // die Liste ungefragt zeigt.
  aus?: boolean;
  // Fehlt der Wert, ist die Spalte nicht sortierbar.
  wert?: (z: T) => unknown;
  /**
   * Die EINE Spalte der Datenbank, aus der diese Listenspalte liest –
   * wenn es genau eine ist.
   *
   * Nur damit lässt sich „zeig mir alle ohne E-Mail" in der Datenbank
   * beantworten statt in der Anwendung. Der Unterschied ist nicht
   * Geschwindigkeit, sondern Richtigkeit: Die Liste lädt höchstens
   * 2000 Zeilen, ein Filter über das Geladene fände also nur die
   * Lücken unter den ersten 2000 – und behauptete, das seien alle.
   *
   * „Name" hat keine, weil sie aus Vorname und Name entsteht. Eine
   * Spalte ohne `feld` ist schlicht nicht filterbar, und das Fenster
   * bietet sie gar nicht erst an.
   */
  feld?: string;
  /**
   * Womit `feld` gefüllt ist. Entscheidet, was „ohne Wert" heisst.
   *
   * Bei Text ist das null oder der leere String. Bei einer Zahl ist es
   * null oder 0 – ein Rabatt von 0 % IST kein Rabatt, und `<> ''` auf
   * einer Zahlenspalte weist Postgres überhaupt ab (geprüft am
   * 02.01.2027). Vorgabe ist Text, weil das der Normalfall ist.
   */
  feldTyp?: "text" | "zahl" | "ja_nein";
  /**
   * Was der Filter dieser Spalte anbietet.
   *
   * „vorhanden" (Vorgabe) ist die Frage, die sich bei den meisten
   * Spalten stellt: gefüllt oder leer. Bei PLZ und Ort stellt sie sich
   * anders – dort will man einen Bereich oder einen bestimmten Wert,
   * und „alle mit PLZ" wäre eine Antwort auf eine Frage, die niemand
   * hat.
   */
  filterArt?: "vorhanden" | "bereich" | "auswahl";
  /**
   * Nur für „bereich": das Feld, über das verglichen wird – wenn das
   * ein anderes ist als `feld`.
   *
   * Die PLZ steht als TEXT in der Datenbank, und das bleibt richtig
   * (führende Nullen, „A-6900"). Ein „von – bis" auf Text vergleicht
   * aber Zeichen für Zeichen und stellt „79576" vor „8001". Verglichen
   * wird deshalb über `plz_zahl` (Migration 0090).
   */
  bereichsFeld?: string;
  /**
   * Der Wert für den Export als Klartext.
   *
   * `zelle` gibt einen Link oder ein Abzeichen zurück – in einer
   * Excel-Zelle steht davon nichts Brauchbares. Ohne `text` wird
   * `wert` genommen; nur wo beides auseinanderfällt (Strasse mit
   * Hausnummer), braucht es eine eigene Angabe.
   */
  text?: (z: T) => string | number | null;
  klasse?: string;
  zelle: (z: T) => ReactNode;
  // Wert für die Fusszeile, z.B. eine Summe. Die Berechnung gehört zur
  // Spalte: Wird sie ausgeblendet, verschwindet auch ihre Summe – und
  // niemand muss ein colSpan nachzählen.
  fuss?: (zeilen: T[]) => ReactNode;
};

export function standardSchluessel<T>(alle: Spalte<T>[]): string[] {
  return alle.filter((s) => s.fest || !s.aus).map((s) => s.key);
}

// Liest die gespeicherte Auswahl der angemeldeten Person und gibt die
// sichtbaren Spalten zurück.
//
// Die Reihenfolge ist immer die des Katalogs, nicht die der gespeicherten
// Liste: Spalten umzuordnen ist eine eigene Sache und wäre hier nur ein
// zufälliges Nebenergebnis davon, in welcher Reihenfolge jemand die
// Häkchen gesetzt hat.
export async function sichtbareSpalten<T>(
  liste: string,
  alle: Spalte<T>[]
): Promise<{ sichtbar: Spalte<T>[]; gewaehlt: string[] }> {
  const supabase = await createClient();

  // Die Regel aus 0048 lässt ohnehin nur die eigene Zeile zu, deshalb
  // genügt der Listenschlüssel als Bedingung.
  const { data } = await supabase
    .from("spaltenwahl")
    .select("spalten")
    .eq("liste", liste)
    .maybeSingle();

  const gespeichert = (data?.spalten as string[] | undefined) ?? null;
  const sichtbar = gespeichert
    ? alle.filter((s) => s.fest || gespeichert.includes(s.key))
    : alle.filter((s) => s.fest || !s.aus);

  return { sichtbar, gewaehlt: sichtbar.map((s) => s.key) };
}

// Sortiert die Zeilen nach dem Wunsch aus der Adresse.
//
// Steht hier und nicht auf jeder Seite, weil der Sortierwert ohnehin
// schon in der Spalte steht – die Seite müsste ihn sonst ein zweites Mal
// nachschlagen. Ohne Sortierwunsch bleibt die Reihenfolge der Abfrage.
export function sortiere<T>(
  zeilen: T[],
  spalten: Spalte<T>[],
  sort: string | undefined,
  richtung: string | undefined
): T[] {
  const spalte = sort ? spalten.find((s) => s.key === sort) : undefined;
  const wert = spalte?.wert;
  if (!wert) return zeilen;
  const faktor = richtung === "ab" ? -1 : 1;
  return [...zeilen].sort((a, b) => faktor * vergleiche(wert(a), wert(b)));
}

// ---------------------------------------------------------------------
// Filter je Spalte
// ---------------------------------------------------------------------
//
// Bewusst nur drei Zustände und keine Abfragesprache: „alle", „mit
// Wert", „ohne Wert". Das beantwortet die Frage, die im Betrieb
// wirklich gestellt wird – wen können wir anschreiben, wen nicht –,
// und es gibt keine Eingabe, die man falsch machen kann.

export type Filterzustand = "mit" | "ohne";

/** Ein Bereich „von – bis"; beide Enden sind einzeln weglassbar. */
export type Filterbereich = { von?: string; bis?: string };


export type Filterwahl = {
  /** Spalten mit „nur mit" / „nur ohne". */
  vorhanden: Record<string, Filterzustand>;
  /** Spalten mit „von – bis". */
  bereich: Record<string, Filterbereich>;
  /** Spalten mit einem festen Wert, z.B. Ort = Oftringen. */
  wert: Record<string, string>;
};

/**
 * Liest die Filter aus der Adresse.
 *
 *   f_<key>=mit|ohne   gefüllt oder leer
 *   fv_<key>=…         von
 *   fb_<key>=…         bis
 *   fw_<key>=…         genau dieser Wert
 */
export function filterAus(params: Record<string, string | undefined>): Filterwahl {
  const wahl: Filterwahl = { vorhanden: {}, bereich: {}, wert: {} };
  for (const [name, wert] of Object.entries(params)) {
    if (!wert) continue;
    if (name.startsWith("f_")) {
      if (wert === "mit" || wert === "ohne") wahl.vorhanden[name.slice(2)] = wert;
    } else if (name.startsWith("fv_")) {
      const von = bereichsende(wert);
      if (von !== null) wahl.bereich[name.slice(3)] = { ...wahl.bereich[name.slice(3)], von };
    } else if (name.startsWith("fb_")) {
      const bis = bereichsende(wert);
      if (bis !== null) wahl.bereich[name.slice(3)] = { ...wahl.bereich[name.slice(3)], bis };
    } else if (name.startsWith("fw_")) {
      wahl.wert[name.slice(3)] = wert;
    }
  }
  return wahl;
}

/** Wie viele Filter gesetzt sind – für den Zähler am Knopf. */
export function filterAnzahl(wahl: Filterwahl): number {
  return (
    Object.keys(wahl.vorhanden).length +
    Object.keys(wahl.bereich).length +
    Object.keys(wahl.wert).length
  );
}

/** Was die Filter als Satz sagen – für den Hinweis über der Liste. */
export function filterText<T>(spalten: Spalte<T>[], wahl: Filterwahl): string[] {
  const titel = (key: string) => spalten.find((s) => s.key === key)?.titel ?? null;
  const saetze: string[] = [];

  for (const [key, zustand] of Object.entries(wahl.vorhanden)) {
    const t = titel(key);
    if (t) saetze.push(zustand === "mit" ? `mit ${t}` : `ohne ${t}`);
  }
  for (const [key, b] of Object.entries(wahl.bereich)) {
    const t = titel(key);
    if (!t || (!b.von && !b.bis)) continue;
    if (b.von && b.bis) saetze.push(`${t} ${b.von}–${b.bis}`);
    else if (b.von) saetze.push(`${t} ab ${b.von}`);
    else saetze.push(`${t} bis ${b.bis}`);
  }
  for (const [key, w] of Object.entries(wahl.wert)) {
    const t = titel(key);
    if (t) saetze.push(`${t}: ${w}`);
  }
  return saetze;
}
