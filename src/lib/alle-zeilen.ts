/**
 * Alle Zeilen einer Abfrage holen – auch mehr als tausend.
 *
 * PostgREST liefert nie mehr als 1000 Zeilen. Das ist keine Vorgabe, die
 * sich pro Abfrage aufheben lässt: Gemessen am 26.12.2026 geben sowohl
 * `.limit(5000)` als auch `.range(0, 4999)` genau 1000 Zeilen zurück, bei
 * 20'880 Zeilen in der Tabelle. Und zwar ohne Fehler und ohne Hinweis.
 *
 * Genau das hatte der Export: Die Excel-Datei für die Buchhaltung brach
 * bei 1000 Zeilen ab, und niemand sah es der Datei an. Eine zu kurze Liste
 * ist schlimmer als eine Fehlermeldung – sie wird weiterverarbeitet.
 *
 * Wer eine Menge verarbeitet, die wachsen kann, holt sie über diesen
 * Helfer. Wer nur anzeigt, begrenzt besser bewusst und zeigt Seiten.
 */

/** Was PostgREST höchstens auf einmal herausgibt. */
export const HOECHSTZAHL_JE_ABFRAGE = 1000;

type Seite<T> = { data: T[] | null; error: { message: string } | null };

export type AlleZeilenErgebnis<T> = {
  daten: T[];
  fehler: string | null;
  /** Nur mit `kappenBei`: Es gäbe mehr Zeilen, als zurückgegeben werden. */
  gekappt?: boolean;
};

/**
 * Blättert so lange, bis keine Zeilen mehr kommen.
 *
 * `holeSeite` bekommt die Zeilengrenzen und muss daraus eine NEUE Abfrage
 * bauen – ein PostgREST-Abfrageobjekt lässt sich kein zweites Mal
 * ausführen.
 *
 * WICHTIG, und die Stelle, an der Blättern still falsch wird: Die Abfrage
 * muss **eindeutig** sortiert sein. Eine Sortierung nur nach `datum` reicht
 * nicht – bei gleichem Datum darf die Datenbank die Reihenfolge zwischen
 * zwei Aufrufen ändern, und dann erscheint eine Zeile doppelt, während eine
 * andere fehlt. Immer ein eindeutiges Feld anhängen:
 *
 *     .order("datum", { ascending: true }).order("id", { ascending: true })
 *
 * `schluessel` ist der Rettungsanker dafür: Ist er gesetzt, prüft der
 * Helfer beim Zusammensetzen auf Doppelte und bricht ab, statt eine still
 * falsche Menge zurückzugeben.
 *
 * `hoechstens` verhindert, dass ein Versehen (fehlender Filter) den Server
 * mit Millionen Zeilen beschäftigt. Wird die Zahl erreicht, bricht der
 * Helfer ab – mit einem Fehler, nicht mit einer kurzen Liste.
 *
 * `kappenBei` ist der andere Fall und ausdrücklich etwas anderes: Eine
 * ANZEIGE darf bei sehr vielen Zeilen aufhören, solange sie es sagt.
 * Dann kommt zurück, was geladen wurde, plus `gekappt: true` – und die
 * aufrufende Maske ist verpflichtet, das sichtbar zu machen. Ohne diese
 * Pflicht wäre es genau die stille Kürzung, gegen die es diesen Helfer
 * gibt.
 */
export async function alleZeilen<T>(
  holeSeite: (von: number, bis: number) => PromiseLike<Seite<T>>,
  optionen: {
    schluessel?: (zeile: T) => string;
    hoechstens?: number;
    kappenBei?: number;
  } = {}
): Promise<AlleZeilenErgebnis<T>> {
  const { schluessel, hoechstens = 100_000, kappenBei } = optionen;

  const daten: T[] = [];
  const gesehen = schluessel ? new Set<string>() : null;

  for (let von = 0; ; von += HOECHSTZAHL_JE_ABFRAGE) {
    const { data, error } = await holeSeite(von, von + HOECHSTZAHL_JE_ABFRAGE - 1);
    if (error) return { daten: [], fehler: error.message };

    const seite = data ?? [];
    if (seite.length === 0) break;

    if (gesehen && schluessel) {
      for (const zeile of seite) {
        const k = schluessel(zeile);
        if (gesehen.has(k)) {
          return {
            daten: [],
            fehler:
              "Beim seitenweisen Laden kam eine Zeile doppelt. Das heisst, die " +
              "Abfrage ist nicht eindeutig sortiert – es fehlt ein eindeutiges " +
              "Feld in der Sortierung (z.B. zusätzlich nach id). Abgebrochen, " +
              "weil das Ergebnis sonst still unvollständig wäre.",
          };
        }
        gesehen.add(k);
      }
    }

    daten.push(...seite);

    // Eine unvollständige Seite ist die letzte.
    if (seite.length < HOECHSTZAHL_JE_ABFRAGE) break;

    // Genug für die Anzeige. Eine Seite mehr wurde NICHT geholt – dass
    // es weitergeht, weiss der Aufrufer, weil die letzte Seite voll war.
    if (kappenBei !== undefined && daten.length >= kappenBei) {
      return { daten: daten.slice(0, kappenBei), fehler: null, gekappt: true };
    }

    if (daten.length >= hoechstens) {
      return {
        daten: [],
        fehler:
          `Mehr als ${hoechstens.toLocaleString("de-CH")} Zeilen. Das ist für diesen ` +
          "Weg zu viel – bitte den Zeitraum eingrenzen.",
      };
    }
  }

  return { daten, fehler: null, gekappt: false };
}
