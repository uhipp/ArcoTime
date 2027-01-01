import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { alleZeilen } from "@/lib/alle-zeilen";
import { heuteIso } from "@/lib/date-utils";
import type { Kunde } from "@/lib/types";
import { KUNDEN_SPALTEN } from "@/lib/kunden-spalten";
import { sichtbareSpalten, filterText } from "@/lib/listen-spalten";
import { baueKundenabfrage, kundenfilterAus } from "@/lib/kunden-abfrage";
import { getCurrentOrganisation } from "@/lib/get-profile";

// Die Adressliste als Excel-Datei.
//
// Zwei Entscheidungen, die man der Datei nicht ansieht und deshalb
// wissen muss:
//
// 1. Exportiert werden die SICHTBAREN Spalten, nicht alle. Wer die
//    Liste für einen bestimmten Zweck eingerichtet hat, will genau die
//    Datei – sonst müsste er in Excel wieder Spalten löschen, und die
//    Einrichtung der Liste wäre umsonst gewesen.
//
// 2. Exportiert wird ALLES, was die Filter treffen – nicht nur die
//    2000 Zeilen, die die Liste zeigt. Eine Anzeige darf abschneiden,
//    solange sie es sagt; eine Datei, mit der jemand weiterarbeitet,
//    darf es nicht. Sie wird weitergereicht, und niemand sieht ihr an,
//    dass ein Teil fehlt.
export const maxDuration = 120;

export async function GET(request: NextRequest) {
  const supabase = await createClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const params = Object.fromEntries(request.nextUrl.searchParams.entries());
  const f = kundenfilterAus(params);

  // Dieselbe Spaltenauswahl wie auf der Seite – sie steht je Person in
  // der Datenbank und wird hier neu gelesen, nicht aus der Adresse
  // übernommen: Was der Anwender sieht, ist die Wahrheit.
  const { sichtbar } = await sichtbareSpalten("kunden", KUNDEN_SPALTEN);

  const { daten, fehler } = await alleZeilen<Kunde>(
    (von, bis) =>
      baueKundenabfrage(supabase, "*", f)
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(von, bis) as unknown as PromiseLike<{
        data: Kunde[] | null;
        error: { message: string } | null;
      }>,
    { schluessel: (k) => k.id }
  );

  if (fehler) {
    return NextResponse.json({ error: fehler }, { status: 500 });
  }

  const organisation = await getCurrentOrganisation();
  const mappe = new ExcelJS.Workbook();
  mappe.creator = "ArcoTime";
  const blatt = mappe.addWorksheet("Adressen");

  blatt.columns = sichtbar.map((s) => ({
    header: s.titel,
    key: s.key,
    width: Math.max(12, Math.min(40, s.titel.length + 6)),
  }));
  blatt.getRow(1).font = { bold: true };

  for (const kunde of daten) {
    blatt.addRow(
      Object.fromEntries(
        sichtbar.map((s) => {
          // `zelle` gibt einen Link oder ein Abzeichen zurück – in einer
          // Excel-Zelle steht davon nichts Brauchbares. Deshalb `text`,
          // sonst `wert`.
          const roh = s.text ? s.text(kunde) : (s.wert?.(kunde) ?? null);
          if (roh === null || roh === undefined) return [s.key, null];
          if (typeof roh === "number" || typeof roh === "string") return [s.key, roh];
          return [s.key, String(roh)];
        })
      )
    );
  }

  // Autofilter über die Überschriften: Wer weiterfiltern will, soll
  // nicht erst den Bereich markieren müssen.
  if (daten.length > 0) {
    blatt.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sichtbar.length },
    };
  }
  blatt.views = [{ state: "frozen", ySplit: 1 }];

  const puffer = await mappe.xlsx.writeBuffer();

  // Der Dateiname sagt, was drinsteht – sonst liegen drei Exporte im
  // Downloadordner und niemand weiss, welcher der gefilterte war.
  const zusatz = [
    f.nur === "kunden" ? "nur Kunden" : f.nur === "adressen" ? "nur Adressen" : null,
    f.q ? `Suche ${f.q}` : null,
    ...filterText(KUNDEN_SPALTEN, f.filter),
  ].filter(Boolean);
  const name = ["Adressen", organisation?.name, ...zusatz, heuteIso()]
    .filter(Boolean)
    .join("-")
    .replace(/[^\p{L}\p{N}-]+/gu, "-")
    .replace(/-+/g, "-");

  return new NextResponse(puffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}.xlsx"`,
    },
  });
}
