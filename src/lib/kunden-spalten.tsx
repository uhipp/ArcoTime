import Link from "next/link";
import type { Kunde } from "@/lib/types";
import type { Spalte } from "@/lib/listen-spalten";

// Spaltenkatalog der Adressliste.
//
// Er bietet mehr an, als die Liste ungefragt zeigt: Telefon und Adresse
// braucht die Disposition täglich, in der Buchhaltung stehen sie nur im
// Weg. Was "aus" trägt, ist zunächst ausgeblendet und lässt sich über
// "Spalten" dazuholen.
//
// Steht in einer eigenen Datei und nicht mehr in der Seite, weil ihn
// zwei brauchen: die Liste und der Excel-Export. Zwei Kataloge wären
// zwei Wahrheiten – und die Spalte, die im Export fehlt, fällt erst
// auf, wenn jemand die Datei öffnet.
export const KUNDEN_SPALTEN: Spalte<Kunde>[] = [
  {
    key: "name",
    titel: "Name",
    fest: true,
    // Kein `feld`: Der Name entsteht aus zwei Spalten, und ein Filter
    // „ohne Name" wäre ohnehin sinnlos – Name ist ein Pflichtfeld.
    wert: (k) => [k.vorname, k.name].filter(Boolean).join(" ") || null,
    zelle: (k) => (
      <span className="flex items-center gap-2">
        <Link href={`/kunden/${k.id}`} className="text-arcos-steel hover:underline">
          {k.vorname ? `${k.vorname} ` : ""}
          {k.name}
        </Link>
        {/* Die Liste IST das Adressbuch und zeigt deshalb auch Partner ohne
            Kundenrolle – ein Eigentümer wäre sonst nicht erreichbar. Dann
            muss sie es aber sagen (0074). */}
        {!k.ist_kunde && (
          <span
            title="Geschäftspartner ohne Kundenrolle – erscheint nicht in der Auswahl eines Auftrags"
            className="rounded bg-gray-100 text-gray-500 text-xs px-1.5 py-0.5"
          >
            nur Adresse
          </span>
        )}
      </span>
    ),
  },
  {
    key: "strasse",
    titel: "Strasse",
    aus: true,
    feld: "strasse",
    wert: (k) => k.strasse,
    // Im Export gehört die Hausnummer dazu – eine Adressliste ohne
    // Nummer ist für einen Serienbrief unbrauchbar.
    text: (k) => [k.strasse, k.hausnummer].filter(Boolean).join(" ") || null,
    zelle: (k) => [k.strasse, k.hausnummer].filter(Boolean).join(" ") || "–",
  },
  {
    key: "plz",
    titel: "PLZ",
    aus: true,
    feld: "plz",
    // „von – bis" statt „gefüllt oder leer": Nach einer Adresse OHNE
    // Postleitzahl sucht niemand, nach allen zwischen 4000 und 4999
    // schon. Verglichen wird über plz_zahl (0090), weil ein
    // Textvergleich „79576" vor „8001" stellt.
    filterArt: "bereich",
    bereichsFeld: "plz_zahl",
    wert: (k) => k.plz,
    zelle: (k) => k.plz ?? "–",
    klasse: "px-4 py-2 whitespace-nowrap",
  },
  {
    key: "ort",
    titel: "Ort",
    feld: "ort",
    // Eine Auswahl der vorkommenden Orte statt eines Textfelds: Wer
    // „Oftringen" tippen muss, tippt irgendwann „oftringen " und
    // findet nichts.
    filterArt: "auswahl",
    wert: (k) => k.ort,
    zelle: (k) => k.ort ?? "–",
  },
  {
    key: "telefon",
    titel: "Telefon",
    aus: true,
    feld: "telefon",
    wert: (k) => k.telefon,
    zelle: (k) =>
      k.telefon ? (
        <a href={`tel:${k.telefon}`} className="text-arcos-steel hover:underline">
          {k.telefon}
        </a>
      ) : (
        "–"
      ),
    klasse: "px-4 py-2 whitespace-nowrap",
  },
  {
    key: "email",
    titel: "E-Mail",
    feld: "email",
    wert: (k) => k.email,
    zelle: (k) =>
      k.email ? (
        <a href={`mailto:${k.email}`} className="text-arcos-steel hover:underline">
          {k.email}
        </a>
      ) : (
        "–"
      ),
  },
  {
    key: "schluessel",
    titel: "Adress-Schlüssel",
    feld: "adress_schluessel",
    wert: (k) => k.adress_schluessel,
    zelle: (k) => k.adress_schluessel ?? "–",
  },
  {
    key: "rabatt",
    titel: "Rabatt",
    aus: true,
    feld: "standard_rabatt_prozent",
    feldTyp: "zahl",
    wert: (k) => k.standard_rabatt_prozent,
    // Im Export die blanke Zahl: Mit „12 %" als Text lässt sich in
    // Excel nicht rechnen.
    text: (k) => k.standard_rabatt_prozent ?? null,
    zelle: (k) => (k.standard_rabatt_prozent ? `${k.standard_rabatt_prozent} %` : "–"),
    klasse: "px-4 py-2 whitespace-nowrap",
  },
];
