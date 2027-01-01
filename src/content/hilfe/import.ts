import type { HilfeArtikel } from "./typen";

export const importArtikel: HilfeArtikel[] = [
  {
    slug: "datenimport",
    titel: "Adressen importieren",
    kategorie: "Verwaltung (Admin)",
    stichworte: [
      "import",
      "excel",
      "csv",
      "adressen",
      "kunden",
      "übernahme",
      "umstieg",
      "comatic",
      "zuordnung",
      "vorlage",
    ],
    routen: ["/import"],
    inhalt: `
Unter **Import** (nur für Admins sichtbar) übernehmt ihr Adressen aus einer Excel- oder CSV-Datei, statt sie abzutippen. Typischer Fall: Beim Umstieg liegen die Kunden schon in der Buchhaltung oder in einer Liste.

## Wie die Maske aufgebaut ist

Links wählt ihr die Datei und sagt, **welche Spalte welches Feld ist**. Rechts steht die Datei selbst – so seht ihr beim Zuordnen, was tatsächlich in der Spalte steht. Eine Spalte "Adresse2" sagt nichts; "Baselmattweg 45" sagt alles.

## Vorgehen

1. **Datei wählen.** Excel (.xlsx) oder CSV. Die Feldnamen müssen in **Zeile 1** stehen.
2. **Zuordnung prüfen.** ArcoTime schlägt anhand der Spaltennamen eine Zuordnung vor. Der Vorschlag ist ein Vorschlag: Er steht sichtbar in den Auswahllisten, und neben jedem Feld steht ein Beispielwert aus eurer Datei. Was nicht passt, stellt ihr um; was ihr nicht wollt, setzt ihr auf *nicht übernehmen*.
3. **Import prüfen.** Zeigt Zeile für Zeile, was passieren würde – ohne etwas zu ändern. **Oben steht, was eine Entscheidung braucht**, darunter ein Strich und dahinter alles, was ohne Rückfrage durchläuft. Ihr arbeitet die Liste von oben ab und hört beim Strich auf.
4. **Importieren.** Erst dieser Knopf schreibt.

## Was zugeordnet werden muss

Pflicht ist allein **Name / Firma**. Alles andere ist freiwillig; nicht zugeordnete Felder bleiben leer oder behalten ihren Standardwert (Land CH, Währung CHF, Zahlungsfrist 30 Tage, Rabatt 0 %, "Ist Kunde" ja).

### Wo ArcoTime zwei Felder hat und eure Datei eines

**Strasse und Hausnummer** führt ArcoTime getrennt. Eine Spalte genügt trotzdem: Eine Hausnummer am Ende wird automatisch abgetrennt – "Baselmattweg 45" wird zu Strasse *Baselmattweg* und Nr. *45*. "Im Winkel" bleibt ganz im Strassenfeld. Führt eure Datei die Nummer in einer eigenen Spalte, ordnet ihr beide zu.

**PLZ und Ort** ebenso. Steht bei euch "4123 Allschwil" in einer Spalte, ordnet ihr diese dem Feld **"PLZ und Ort (eine Spalte)"** zu und lasst PLZ und Ort darunter leer. Die führende Zahl wird zur PLZ, der Rest zum Ort; ein Länderkürzel davor ("CH-8001 Zürich") fällt weg. Hat eure Datei zwei getrennte Spalten, ordnet ihr wie gewohnt PLZ und Ort einzeln zu – beides gleichzeitig lehnt die Prüfung ab, weil dann nicht zu erkennen wäre, was gelten soll.

## Der Adress-Schlüssel bleibt in der Regel leer

ArcoTime vergibt jeder Adresse selbst eine kurze, fortlaufende Nummer ab 10001 (siehe [Adressen](/hilfe/kunden)). Diese Nummer geht beim Export in die Buchhaltung mit und sorgt dort dafür, dass ein Auftrag der richtigen Adresse zugeordnet wird statt eine neue anzulegen.

Deshalb ordnet ihr eine Spalte mit den Nummern des alten Systems **normalerweise nicht** zu: Ihr holt euch die ArcoTime-Nummern nach dem Import aus der Adressliste und tragt sie im anderen System als Fremdreferenz nach.

**Ausnahme – und für den Abgleich mit der Buchhaltung der wichtigere Fall:** Steht in eurer Datei bereits die ArcoTime-Nummer als Fremdreferenz (in Comatic das Feld *Remote_ID*), dann ordnet die Spalte zu. Der Import findet darüber die richtige Adresse, ganz ohne Namensvergleich – das ist der sicherste Weg.

Darunter erscheint dann ein Häkchen: **"Den Adress-Schlüssel aus der Datei auch speichern"**. Lasst es leer. Ohne Häkchen dient die Spalte nur dem Wiedererkennen; eine bestehende Adresse wird gefunden, eine **neue** bekommt trotzdem ihre eigene ArcoTime-Nummer. Mit Häkchen würde die Nummer des anderen Systems übernommen – das wollt ihr nur, wenn ihr dessen Nummernkreis bewusst weiterführt. Die Schlüssel müssen dann eindeutig sein; ein doppelter wird in der Prüfung als Fehler angezeigt.

## Adressen, die es schon gibt

Wiedererkannt wird eine Adresse an **Name und Vorname** – oder am Adress-Schlüssel, wenn ihr die Spalte zugeordnet habt. Die **PLZ entscheidet erst, wenn mehrere bestehende Adressen gleich heissen**: Sie fehlt in der Praxis zu oft, um darüber zu stolpern. **Umlaute und ihre Umschrift gelten als dasselbe** – „Grüninger AG" und „Grueninger AG" sind eine Adresse, „Müller" und „Möller" nicht.

Ihr entscheidet, was mit einer erkannten Adresse geschieht:

* **Übergehen** (Vorgabe): Nur anlegen, was fehlt. Nichts Bestehendes wird angefasst.
* **Aktualisieren**: Die Werte aus der Datei werden übernommen – aber nur dort, wo die Datei etwas stehen hat. Eine leere Spalte löscht nichts.

Das ist nur die **Vorgabe**. In der Prüfung steht bei jeder Zeile eine Auswahlliste, mit der ihr für genau diese Zeile etwas anderes bestimmt: *neu anlegen*, *übergehen* oder *anpassen* – und bei *anpassen* auch, **welche** bestehende Adresse gemeint ist. Das braucht es, weil ein echter Bestand nicht einheitlich ist: Die eine Adresse soll angepasst werden, die nächste nicht, und bei der dritten wisst nur ihr, dass zwei verschieden geschriebene Namen derselbe Betrieb sind.

In der Liste stehen nur die Adressen, die für diese Zeile in Frage kommen – die gefundene und die ähnlich heissenden. Ist die richtige nicht dabei, führt der letzte Eintrag **"andere Adresse suchen …"** zu einem Suchfeld über den ganzen Bestand.

Nach jeder Änderung rechnet ArcoTime die Vorschau neu, und die Zahlen oben stimmen sofort. **Die Reihenfolge der Zeilen bleibt dabei stehen** – eine Zeile, die ihr gerade bearbeitet habt, springt nicht an eine andere Stelle. Bei 300 Adressen wäre das Suchen sonst die eigentliche Arbeit.

### Unterschiede sehen und entscheiden

Passt eine Zeile auf eine bestehende Adresse, steht in der Vorschau, **wie viele Felder abweichen**. Ein Klick darauf klappt die Gegenüberstellung auf: je Feld nebeneinander, was in ArcoTime steht und was in der Datei – und daneben die Wahl, was gelten soll.

Vorbelegt ist immer **die Datei**: Wer eine geprüfte Adressliste einliest, will sie übernehmen, sonst hätte er sie nicht eingelesen. Aber jede einzelne Abweichung lässt sich auf **behalten** stellen, und zwei Knöpfe schalten eine ganze Adresse auf einmal um. Der durchgestrichene Wert ist der, der verschwindet.

Steht eine Zeile auf *übergehen*, ist die Gegenüberstellung reine Ansicht – sie zeigt, was liegen bliebe. Auch dort steht die Zahl der Abweichungen in der Bemerkung, damit "gibt es bereits" nicht mit "ist schon richtig" verwechselt wird. Wollt ihr die Zeile doch übernehmen, stellt ihr sie in der Auswahlliste auf *anpassen*; dann werden die Felder wählbar.

Ist eine gefundene Adresse in allen Feldern identisch, wird sie übergangen statt geändert. Eine Änderung ohne Änderung ist keine.

### Wenn der Name nicht genau stimmt

Heisst eine Adresse in eurer Datei anders als in ArcoTime – „Muster AG" hier, „Muster Meisterhaft" dort –, kann ArcoTime nicht raten. Es schweigt aber auch nicht: Die Zeile wird als **neu** geführt und trägt in der Vorschau den Hinweis *„Ähnlich heisst bereits: …"* mit dem Adress-Schlüssel der bestehenden.

In der Auswahlliste daneben steht die ähnlich heissende Adresse dann ganz oben unter **Vorgeschlagen**. Ein Klick darauf, und die Zeile wird nicht mehr angelegt, sondern passt die bestehende an – samt Gegenüberstellung aller Felder. Ist die richtige Adresse nicht unter den Vorschlägen, findet ihr darunter unter **Alle Adressen** den ganzen Bestand.

**Zwei Zeilen können nie dieselbe bestehende Adresse ändern.** Wählt ihr für eine zweite Zeile dieselbe Adresse wie für eine frühere, ist das ein Fehler mit Angabe der anderen Zeile – sonst würde die zweite die erste überschreiben.

**Doppelte Zeilen in der Datei** werden von selbst zusammengefasst. Das ist der Normalfall bei Exporten aus einer Buchhaltung: Dort steht je Auftrag eine Zeile, dieselbe Adresse also vier- und fünfmal. Angelegt wird sie einmal.

## Fehlerhafte Zeilen

Eine Zeile ohne Namen oder mit Text in einem Zahlenfeld wird in der Prüfung als Fehler angezeigt und **übergangen**; der Rest läuft durch. Wer sie mitnehmen will, korrigiert die Datei und importiert noch einmal – schon Angelegtes wird dann übergangen.

## Zuordnung merken

Wer dieselbe Liste regelmässig einliest, speichert die Zuordnung unter einem Namen als **Vorlage** und wählt sie beim nächsten Mal aus.

## Rückgängig machen

Jeder Import wird protokolliert: wer, wann, welche Datei, wie viele Adressen. Solange er nicht rückgängig gemacht wurde, steht daneben ein Knopf dafür. Angelegte Adressen werden gelöscht, geänderte auf den Stand von vorher zurückgesetzt.

Eine Ausnahme: Adressen, an denen inzwischen ein Auftrag, eine Anfrage oder ein Dokument hängt, **bleiben stehen**. Sie zu löschen hiesse, diese Arbeit mitzulöschen. ArcoTime sagt danach, wie viele das waren.

## Grenzen

Eine Datei darf höchstens 10 MB gross sein, und es werden höchstens 10 000 Zeilen auf einmal gelesen. Grössere Bestände importiert ihr in mehreren Dateien – schon Angelegtes wird beim zweiten Durchgang übergangen.

Eine alte **.xls**-Datei wird nicht gelesen. In Excel einmal über "Speichern unter" als .xlsx oder CSV ablegen.
`,
  },
];
