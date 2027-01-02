/**
 * Ein Ende eines „von – bis"-Filters auf das bringen, was sich
 * vergleichen lässt: nur die Ziffern, höchstens neun davon.
 *
 * Eigenes Modul, weil beide Seiten es brauchen – die Abfrage auf dem
 * Server und das Filterfenster im Browser. `listen-spalten` zieht den
 * Supabase-Server mit und kann deshalb nicht der Ort dafür sein.
 *
 * Höchstens neun Ziffern, weil die Datenbank die Vergleichsspalte
 * genauso bildet (Migration 0090). Ohne diese Grenze liesse sich mit
 * einer langen Ziffernfolge ein Wert erfragen, der nicht mehr in ein
 * int passt – Postgres weist die ganze Abfrage dann ab, und der
 * Datenbankfehler stand für alle sichtbar in der Maske.
 *
 * Bleibt keine Ziffer übrig, ist das Ende keines: `null`. Die Stelle
 * ist heikler, als sie aussieht, denn `Number("")` ist 0 – damit wäre
 * aus „abcd" ein „ab 0" geworden, das alle Adressen ohne PLZ
 * aussortiert und im Hinweis trotzdem „ab abcd" behauptet.
 */
export function bereichsende(roh: string | undefined | null): string | null {
  if (!roh) return null;
  const ziffern = roh.replace(/[^0-9]/g, "").slice(0, 9);
  return ziffern === "" ? null : String(Number(ziffern));
}
