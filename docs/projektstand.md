# ArcoTime – Projektstand

Lebendes Dokument. Letzte Nachführung: **02.01.2027.**
Es beantwortet drei Fragen: Wo stehen wir, wie arbeiten wir, was ist offen.

---

## 1. Wo wir stehen

**ArcoTime ist seit dem 17.08.2026 live**, mit der Aufschaltung des Schaufensters
auf arcocloud.ch. Es gibt kein „vor dem Livegang" mehr – jede Änderung passiert im
Betrieb.

| | |
|---|---|
| Anwendung | `arcotime.ch` · Vercel (fra1) · Auto-Deploy bei Push auf `main` |
| Datenbank | Supabase, Region Zürich, Pro-Tarif |
| Schaufenster | `arcocloud.ch` · Hostpoint, statisch, wird von Hand hochgeladen |
| Firmenseite | `arcos.ch` · WordPress, verweist unter „Informatik" auf arcocloud.ch |
| Zahlung | Stripe **live**, Stripe Tax aktiv |
| Mandanten | „Arcos Group GmbH" (intern) und „Demo AG" (Demo/Schulung), beide ohne Abo |

Die Quelle des Schaufensters liegt **ausserhalb** des Repos, in OneDrive unter
`ArcoSoftware/arcocloud-schaufenster/` (`index.html`, `arcotime.html`, drei Bilder).

---

## 2. Was am 17.08.2026 entstanden ist

Ein Tag, an dem fast jede Zusage aus den Rechtstexten zum ersten Mal auch technisch
eingelöst wurde – und an dem drei Fehler auffielen, die es sonst bis zum ersten
Kunden geschafft hätten.

**Rechnung und Abo**
- Eigene Rechnungs-PDF im Arcos-Layout (CH mit MWST, Ausland mit Reverse Charge),
  eigener Nummernkreis, Ablage im privaten Bucket, Versand an die Admins mit
  Blindkopie an Arcos. Die Stripe-Rechnung ist abgeschaltet.
- Seite **Einstellungen → Abonnement**: Lizenzen, nächste Verlängerung, alle
  Rechnungen als PDF, Kündigung auf das Periodenende mit Rückzugsmöglichkeit.
  Damit ist AGB Ziffer 6 („Kündigung über die Anwendung") eingelöst.

**Lebenszyklus eines Mandanten (AGB Ziffer 10)**
- **Nachfrist:** 30 Tage nur lesen nach Vertragsende, Trennung über die HTTP-Methode,
  Hinweisleiste über allen Seiten, zwei Erinnerungsmails.
- **Vollexport:** alle Daten als Excel oder JSON, ohne jeden Schreibvorgang.
- **Meldung:** täglicher Auftrag `/api/cron/nachfristen` warnt die Kundin und meldet
  Arcos die fälligen Mandanten. **Gelöscht wird nie automatisch.**
- **Löschung unter /plattform** mit vier Sicherungen: Fenster, solange die Frist läuft ·
  angezeigter Umfang · Abtippen des Namens · Sicherungskopie einen Klick daneben.
  Sie beendet auch das Stripe-Abo – sonst liefe die Belastung weiter.

**Drei Fehler, gefunden durch Produktivtests des Nutzers**
1. `invoice.paid` stieg still aus, weil Stripe das Feld `subscription` verschoben hat.
   Wäre erst bei der ersten Folgezahlung aufgefallen – ohne Freischaltung, ohne Beleg.
2. Eine zweite Einladung derselben Adresse wurde stillschweigend angenommen; die
   Person landete beim Anmelden im falschen Betrieb. Jetzt vorher geprüft, und in der
   Registrierung **vor** der Bezahlung.
3. Die RLS-Ausnahme `or is_platform_admin()` auf `profiles` wirkte in der ganzen
   Anwendung. Kein Kunde sah je fremde Daten – aber Arcos sah fremde Personen in
   jeder Auswahlliste. Entfernt (0070); der Zugriff läuft nur noch unter /plattform.

**Zustellbarkeit**
- Einladungen kommen nicht mehr aus Supabase, sondern aus der Anwendung: mit
  Textteil, eigenem Absender und einem Link auf arcotime.ch. Damit landete die
  Einladung nicht mehr im Spam.
- Alle Systemmails haben neu einen Textteil.
- **Zugangslink erneut senden** in der Mitarbeitendenliste – für abgelaufene
  Einladungen und vergessene Passwörter, ohne das Konto zu löschen.

**Migrationen 0060–0070** sind alle angewendet.

---

## 3. Was am 18.08.2026 entstanden ist

**Die Dateien gehören dazu.** Bis heute erfasste der Vollexport nur die
Datenbankzeilen zu Dokumenten, und beim Löschen eines Mandanten blieben die
hochgeladenen Dateien im Speicher liegen. Damit ist nun auch die letzte offene
Zusage aus AGB Ziffer 10 eingelöst:

- **Dokumente als ZIP** unter Export (`/api/export/dokumente`) – alle Dateien
  in Ordnern nach Kunde, Projekt, Person, Anfrage, Rapport und Zeiteintrag,
  benannt wie beim Hochladen, dazu `Dokumentenliste.csv` für Menschen und
  `dokumente.json` zum Zurückspielen. Gestreamt, ohne Komprimierung, ohne
  jeden Schreibvorgang – funktioniert deshalb auch in der Nachfrist. Nur eine
  Datei liegt zur Zeit im Arbeitsspeicher; das Archiv entsteht beim Senden.
- **Fehlt eine Datei**, bricht der Download nicht ab, aber er schweigt auch
  nicht: `!FEHLENDE-DATEIEN.txt` benennt sie.
- **Die Löschung entfernt die Dateien** – vor den Datenbankzeilen, weil deren
  Pfade die Landkarte sind. Scheitert es, wird nichts weiter gelöscht und der
  Vorgang lässt sich wiederholen; der umgekehrte Fall (leere Datenbank, Dateien
  ohne Besitzer) wäre nicht zu heilen. Das Firmenlogo geht mit, die
  Rechnungs-PDF der Arcos Group bleiben (Art. 958f OR).
- **Der angezeigte Umfang** vor der Löschung nennt neu Anzahl und Grösse der
  Dateien, gelesen aus derselben Funktion, aus der gelöscht wird.
- **Neues Werkzeug** `scripts/dokumente-pruefen.mjs`: vergleicht Dateien und
  Zeilen in beide Richtungen und räumt auf Wunsch auf.

Der erste Lauf des Werkzeugs zeigte, was der Fehler hinterlassen hat: **drei
verwaiste Dateien (50 KB)** aus einem am 9. August gelöschten Testmandanten, und
**fünf Dokumente der Demo AG**, die an Anfragen und Rapporten hängen, die es
nicht mehr gibt. Die verwaisten Dateien sind am 18.08. entfernt; der Eimer ist
seither deckungsgleich mit der Datenbank (verwaiste Dateien 0, Zeilen ohne Datei
0, verwaiste Logos 0).

---

## 4. Was am 21. und 22.08.2026 entstanden ist: die Datenmodell-Leitplanken

Anlass war ein zurückgestelltes Modul. Aus dem Gespräch über Angebote blieb die
Erkenntnis, dass zuerst das Datenmodell offen werden muss – für neue Module wie
für Erweiterungen im Basispaket. Zwei Tage Gespräch, ein Plandokument
(`docs/plan-parteien-standorte.md`) mit A3-Diagramm zum Aufhängen
(`node scripts/datenmodell-diagramm.mjs`), dann fünf Etappen. Die Begründungen
und die verworfenen Wege stehen in `docs/datenmodell-parteien-standorte.md`.

**Etappe 1 – der Rapport hängt am Auftrag** (0071, 0072). `rapporte.projekt_id`
ist Pflicht, `rapporte.kunde_id` fällt weg: Der Kunde ergibt sich aus dem
Auftrag, und zwei Wege zur selben Aussage sind einer zu viel. Dazu die
Leitplanken der Zeiterfassung in der Datenbank statt nur im Formular – keine
Überlappungen je Person (Ausschlussbedingung mit `btree_gist`), nur ein
laufender Timer, eine Herkunftsspalte (web/app/import/system) und ein
Idempotenzschlüssel für die künftige Handy-App.

**Etappe 2 – Bezeichnungen** (0073). Jeder Betrieb nennt die Dinge, wie er sie
nennt: Einzahl, Mehrzahl und Genus je Begriff, dazu Branchenvorlagen, die Arcos
zentral pflegt. Die Mehrzahl lässt sich im Deutschen nicht ableiten, das Genus
auch nicht – ohne beides stünde auf dem Knopf „Neues Auftrag".

**Etappe 3 – Ansprechpersonen und Kontaktkanäle** (0074, 0075). 1 Firma – n
Personen – n Kanäle, und das Häkchen „ist Kunde": Ein Eigentümer, Architekt oder
eine Behörde steht im Adressbuch, ohne in der Auftragsauswahl aufzutauchen.

**Etappe 4 – Standorte, Beteiligte und die neue Kundenmaske** (0076, 0077).
Zwischen Kunde und Auftrag liegt jetzt der Einsatzort. Die Zugehörigkeit eines
Orts zu seinem Kunden ist selbst eine Beteiligtenzeile mit der Rolle „Kunde" –
deshalb kann dieselbe Liegenschaft der Verwaltung X und dem Eigentümer Y
gehören, ohne zweimal erfasst zu werden. Zwei Trigger tragen den laufenden
Betrieb: Der Standardstandort entsteht beim Anlegen eines Kunden von selbst, und
`projekte.standort_id` füllt sich aus ihm – nur deshalb war „not null" in
derselben Migration gefahrlos, obwohl der laufende Code die Spalte noch nicht
kannte.

**Nach dem Ausführen von 0076/0077 nachgezählt** (`scripts/standorte-pruefen.mjs`):
14 Kunden, 14 Standardstandorte – genau einer je Kunde; die fünf Anfahrten am
Kunden sind alle am Ort angekommen; alle 19 Aufträge haben einen Einsatzort, und
keiner zeigt auf den Standort eines fremden Kunden. Beide Trigger greifen auch
bei einem neu angelegten Kunden und einem Auftrag ohne Ortsangabe (an einer
Probe geprüft und wieder entfernt). Das Skript bleibt liegen, weil eine seiner
Regeln für einen Fremdschlüssel unerreichbar ist: „Der Einsatzort eines Auftrags
muss ein Standort SEINES Kunden sein" – die Zugehörigkeit ist selbst eine
Beteiligtenzeile, und keine Bedingung kann das ausdrücken.

Am selben Tag ist die **Kundenmaske** nach `docs/masken-leitlinie.md` neu
gebaut: Liste links, Detail rechts, sieben Reiter, keine scrollende Seite mehr –
Anlass war die Beobachtung des Nutzers, dass man „nicht mehr klar kommt" und
„laufend am Scrollen" ist. Dazu die schmalere Kopfleiste mit dem waagrechten
Logo und die Umbenennung aller Speicherknöpfe („Adresse speichern" statt
„Speichern", kein „Übernehmen" mehr).

---

## 5. Was am 23.08.2026 entstanden ist: der Standort ist eine Adresse

Ein Tag, der mit einem Entwicklungsstop begann. Der Nutzer hat ihn ausgerufen,
nachdem die Standortmaske einen Fehler zeigte — und die Begründung war nicht
der Fehler, sondern das Fehlende: *„Was wir bisher offenbar noch nicht
überlegt haben, ist, was aus diesem Datenmodell dann für Bildschirmmasken und
Papierausdrucke entstehen können."*

Aus dem Gespräch danach kam der Satz, an dem sich künftig jede Maske messen
lässt:

> **Variante A gibt dem Betrieb genau zwei Dinge:** mehrere Adressen je Kunde
> erfassen und wählen, und Auswertungen je Adresse.
> **Alles andere ist in A und B identisch** — bis auf die Anzeige.

Damit sind zwei Entscheidungen aus 0076 zurückgenommen, und beide waren meine:

- **Die zusätzlichen Adressen hängen am Auftrag, nicht am Standort.** Mein
  Vorschlag, beides zu erlauben, hätte Variante B schwächer gemacht (ohne
  Ortsebene gäbe es keinen Weg dorthin) und den Rapport zwei Listen
  zusammenführen lassen.
- **`standorte` bekommt `kunde_id` zurück.** Der Grund, es weggelassen zu
  haben — dieselbe Liegenschaft kann der Verwaltung und dem Eigentümer
  gehören —, ist entfallen: Diese Parteien hängen jetzt am Auftrag, also hat
  ein Standort zu jedem Zeitpunkt genau einen Kunden. Der Verkauf innerhalb
  der Organisation ist ein Wechsel dieser Spalte, protokolliert seit 0053, und
  die Historie zieht mit.

**Was drei Migrationen getan haben**

| | |
|---|---|
| **0078** | `dienstleistungen` → `artikel`, `dienstleistungsklassen` → `artikelklassen`. Der Name war falsch, seit die Tabelle auch Material und Spesen hält. 505 Zeilen Code, kein Datenverlust. |
| **0079** | Der Standort trägt nur noch die Postadresse. `beteiligte` → `projekt_adressen` (nur am Auftrag), `beteiligten_rollen` → `adress_rollen`, `rapport_beteiligte` → `rapport_mitarbeiter`. |
| **0080** | Anfahrt und Zugang am Auftrag, `kunden.anreise_km` und `rapporte.kunde_id` gefallen, die Vortrags-Einstellungen. |

**Der Vortrag** ins nächste Projekt ist eine Einstellung je Betrieb, kein
Gesetz. Dabei fiel auf, dass ein Einwand von mir sich selbst auflöst: Für die
zusätzlichen Adressen ist der Vortrag eine **Verknüpfung** und kostet nichts —
der Eigentümer kommt beim zweiten Auftrag an derselben Liegenschaft von selbst
mit. Nur Anfahrt und Zugang sind Kopien.

**Zwei Masken sind nach der Leitlinie umgebaut**: Kunden (22.08.) und Aufträge
(23.08.). Beide: Liste links, Reiter rechts, keine scrollende Seite. Nebenher
laden sie nur, was der offene Reiter zeigt — die Kundenmaske hatte vorher alle
dreizehn Abfragen in einem `Promise.all`.

**Etappe 3 am selben Tag**: Auf dem Rapport stehen jetzt die Menschen —
„Erreichbar vor Ort" mit Ansprechperson und den zusätzlichen Adressen, Rolle,
Name und Nummer, auf dem Bildschirm und auf dem Ausdruck. Der Zugang steht
neben der Navigation, und die Navigation zielt auf den Einsatzort statt auf die
Anschrift des Kunden — für einen Betrieb mit mehreren Adressen je Kunde war das
bisher der Weg zum falschen Haus. Die zusätzlichen Adressen werden auf den Tag
des Einsatzes gefiltert; ein Eigentümerwechsel verändert alte Rapporte nicht.
Dokument und Bildschirmmaske lesen dieselbe Funktion — zwei Umsetzungen
derselben Regel wären über kurz oder lang zwei Wahrheiten.

**Ein Rückzieher**: Der Dokumentbereich „standort" aus 0076 ist mit 0081
gefallen. Ich hatte ihn stehen gelassen mit dem Argument, der Grundriss
überlebe das Vorhaben — ein praktisches Argument gegen eine bereits getroffene
Regel. Der Nutzer hat es zurückgewiesen, und er hatte recht: Ein Betrieb ohne
Ortsebene hätte keinen Weg zu dieser Ablage, also könnte Variante A etwas, das
Variante B nicht kann.

**Etappe 4, und eine Entscheidung dazu.** Der Nutzer hat vor dem Start gefragt,
ob die Handy-Ansicht den Funktionsumfang kürzt. Antwort und Beschluss:
**Reihenfolge statt Umfang** — auf dem Telefon ist derselbe Umfang verfügbar,
nur anders angeordnet. Etwas zu verstecken kostet Arbeit statt sie zu sparen,
auf dem Telefon sitzt nicht nur der Monteur, und es erzeugt eine Sorte
Supportfall ohne gute Antwort. Was einzelne nicht sehen sollen, ist eine
**Rollenfrage** und gehört ins Berechtigungssystem, wo es auf beiden Geräten
gilt. Eine App im Store bleibt zurückgestellt, bis die Nachfrage da ist.

Umgesetzt: „Mein Tag" zuoberst auf der Startseite (laufender Timer, Einsätze
von heute inklusive Teamrapporte, offene Rapporte aus vergangenen Tagen), die
Kunden- und Auftragsmaske brechen auf dem Telefon in ein Nacheinander um, und
beim offenen Rapport kleben Navigation und Anrufen unten am Rand. Zwei Dinge
waren schon richtig gebaut und blieben unangetastet: der Positions-Timer
(44 px) und das Unterschriftsfeld (Pointer-Events, `touch-none`).

**Was ich nicht prüfen konnte**: wie sich das auf einem echten Gerät anfühlt.
Dafür braucht es eine Anmeldung, und die gehört dem Nutzer.

**Eine neue Arbeitsregel** ist dabei entstanden und steht unten: Ein erkannter
Fehler wird ganz behoben, nicht dokumentiert.

---

## 6. Was am 23.08.2026 entstanden ist: Schweizer Zeit statt Serverzeit

Beim Testen ist aufgefallen, dass der Timer zwei Stunden zu wenig eintrug:
Start um 14:30 ergab 12:30. Die Ursache ist einfach und die Reichweite war
grösser als der Timer – **der Server läuft auf UTC, die Betriebe arbeiten in
UTC+1 im Winter und UTC+2 im Sommer.**

Betroffen war jede Stelle, an der eine Uhrzeit oder ein Kalendertag aus der
Serverzeit entstand, und das waren drei Muster:

| Muster | Was es lieferte |
|---|---|
| `new Date().getHours()` | die UTC-Stunde |
| `toISOString().slice(0, 10)` | den UTC-Kalendertag |
| `zeitstempel.slice(11, 16)` | die UTC-Stunde aus der Zeichenkette |

**Der lehrreiche Teil sind die Planzeiten der Disposition.** Sie wurden als
Zeichenkette ohne Offset geschrieben (`2026-08-23T08:00:00`), und Postgres
legt eine Angabe ohne Offset in der Zeitzone der Sitzung ab – also UTC. Ein
auf 08:00 geplanter Einsatz stand damit als 08:00 UTC in der Datenbank, was
10:00 Schweizer Zeit ist. Beim Anzeigen wurde derselbe Fehler rückwärts
gemacht, deshalb sah es auf dem Bildschirm richtig aus. **Ein Fehler, der sich
selbst verdeckt, weil er auf beiden Seiten gleich gross ist** – aber jeder
Vergleich mit `now()` und jeder Cron-Lauf rechnete zwei Stunden daneben.

Neu steht die Zeitzone an genau einer Stelle (`src/lib/date-utils.ts`,
Konstante `ZEITZONE`), und Uhrzeiten wie Kalendertage entstehen nur noch über
`heuteIso()`, `jetztUhrzeit()`, `uhrzeitAus()`, `tagAus()`, `minutenAus()` und
`zeitstempelCH()`. In der Datenbank ersetzt `heute_ch()` das `current_date`
(0085) – auch in den Funktionskörpern, die Postgres nicht mitzieht (Lehre aus
0082).

**`scripts/zeitzone-pruefen.mjs` hält es dicht.** Der Prüfer hat sich sofort
bezahlt: Nach der Korrektur, die ich für vollständig hielt, hat er **drei
weitere Stellen** gefunden – die Überschneidungsprüfung der Disposition, die
Uhrzeiten im Kalender und die Terminvorschläge im Rapport. Alle drei hätten
weiter mit UTC gerechnet. Zeilen, die richtig sind aber wie der Fehler
aussehen (der Mittagsanker `${datum}T12:00:00`), werden mit dem Kommentar
`zeitzone-ok: <Grund>` freigegeben – ausdrücklich und mit Begründung, statt
über eine Heuristik geraten.

**Was NICHT automatisch korrigiert werden kann:** Die Uhrzeiten in
`start_zeit`/`end_zeit` bestehender Zeiteinträge. Von Hand eingetippte sind
richtig, aus dem Timer stammende um den Offset zu früh – und nach dem Stoppen
wird `timer_gestartet_um` auf null gesetzt, hinterher ist die Herkunft nicht
mehr erkennbar. Eine pauschale Verschiebung würde die von Hand erfassten
kaputtmachen. **Die Dauer stimmt in allen Fällen** (sie wird aus zwei
Zeitstempeln gerechnet, und die Differenz zweier UTC-Zeitpunkte ist richtig);
falsch sind nur die beiden Uhrzeiten daneben. Laufende Timer setzt 0085
gerade, weil dort der Zeitstempel noch steht.

---

## 7. Was am 26.12.2026 entstanden ist: die 1000-Zeilen-Grenze

Eine Lastmessung sollte beantworten, ob ArcoTime bei wachsendem Datenbestand
langsam wird. Die Antwort war: **Tempo ist das kleinere Problem.** Gefunden
wurde ein Rechenfehler.

**PostgREST gibt höchstens 1000 Zeilen heraus** – lautlos und nicht pro
Abfrage aufhebbar. Gemessen: `limit(5000)` und `range(0, 4999)` liefern bei
20'880 vorhandenen Zeilen beide exakt 1000, ohne Fehler. Wer diese Zeilen
danach in JavaScript summiert, bekommt eine zu kleine Zahl, der man nichts
ansieht.

Was das konkret kostete, an echten Daten gemessen:

| Stelle | Fehler |
|---|---|
| Export zum Treuhänder | Excel-Datei brach bei 1000 Zeilen ab |
| Zeitkonto einer Person | **38.5 Stunden** zu wenig im Saldo, knapp eine Arbeitswoche |
| Auswertungen | **43 Prozent** des Umsatzes fehlten |
| Kundenmaske | zu wenig Stunden und Umsatz |
| Datenpflege | Vorschläge fehlten ohne Hinweis |

**Die Behebung hat zwei Formen**, je nach Zweck. Wo summiert wird und der
Zeitraum gross sein kann, rechnet jetzt die Datenbank (`zeitkonto_ist_je_tag`,
`zeitkonto_buchungen_je_monat`, Migration 0086) – das ist richtig UND
schneller: 93 ms statt 410 ms. Wo die einzelnen Zeilen gebraucht werden oder
der Zeitraum ohnehin klein ist, blättert `src/lib/alle-zeilen.ts` durch.

Beim Blättern lauert eine eigene Falle: **Die Sortierung muss eindeutig
sein.** Nur nach `datum` sortiert darf PostgreSQL die Reihenfolge zwischen
zwei Seiten ändern, und dann erscheint eine Zeile doppelt, während eine
andere fehlt. Alle Aufrufe sortieren deshalb zusätzlich nach `id`, und der
Helfer bricht bei Doppelten ab, statt eine still falsche Menge
zurückzugeben.

**`scripts/abfragen-pruefen.mjs` hält es dicht.** Er verbindet zwei Fragen:
Welche Lesezugriffe sind unbegrenzt – und wie viele Zeilen stehen in diesen
Tabellen wirklich? Die Bewertung kommt also aus der Datenbank und nicht aus
einer gepflegten Liste „das wächst, das nicht". Stellen, die durch ihren
Filter begrenzt sind, werden mit `// abfrage-ok: <Grund>` ausdrücklich
freigegeben.

**Der Prüfer hat sofort etwas gefunden, das niemand gesucht hatte:**
Migration 0079 hatte `rapport_beteiligte` in `rapport_mitarbeiter`
umbenannt, der Code zog an **13 Stellen** nicht mit. Gemerkt hat es vier
Monate lang niemand, weil eine fehlgeschlagene Abfrage in einem
`Promise.all` `{ data: null }` liefert statt zu werfen – die Team-Anzeige am
Rapport war einfach leer. Deshalb prüft das Skript jede im Code benutzte
Tabelle auch gegen die Datenbank. Das ist die Ergänzung zu 0082: Dort wurde
gelernt, beim Umbenennen `pg_proc` zu prüfen – aber niemand prüfte den
Anwendungscode.

---

## 8. Was am 01.01.2027 entstanden ist: Adressen importieren

Ein Betrieb, der zu ArcoTime wechselt, hat seine Adressen schon. Sie
abzutippen ist die teuerste Stunde des Umstiegs — und der häufigste Grund,
es sein zu lassen. Seit heute gibt es unter **Import** eine Maske dafür:
links Datei und Feldzuordnung, rechts die Datei selbst.

**Die Anordnung ist die eigentliche Entscheidung.** Wer zuordnet, muss
sehen, was in der Spalte steht — „Adresse2" sagt nichts, „Baselmattweg 45"
sagt alles. Deshalb steht neben jedem Feld ein Beispielwert aus der Datei,
und die zugeordneten Spalten sind in der Tabelle hervorgehoben.

Was dazugehört:

| Teil | Zweck |
|---|---|
| Zuordnungsvorschlag | erkennt gängige Spaltennamen, sichtbar und änderbar |
| Vorlagen (`import_vorlagen`) | dieselbe Liste monatlich, ohne neu zuzuordnen |
| Vorschau | Zeile für Zeile, ohne etwas zu schreiben |
| Läufe mit Rückweg (`import_laeufe`) | Werte von vorher, wie bei der Datenpflege (0052) |

**Der Adress-Schlüssel wird bewusst nicht übernommen.** Das Feld ist
zuordenbar, hat aber keine einzige Erkennungsregel. Entschieden am
01.01.2027: ArcoTime vergibt die Nummern selbst (0087), der Nutzer spielt
sie per Script nach Comatic zurück, und künftige Kunden entstehen in
ArcoTime und wandern mit dem ersten Auftrag hinüber. Die Nummer des
abgebenden Systems einzuschleppen hat Folgen in zwei Systemen — das ist
eine Entscheidung, keine Voreinstellung.

**Zwei Fehler hat das Prüfen der eigenen Arbeit gefunden**, beide von der
Sorte, die nicht auffällt:

*`Number("")` ist 0.* In einer Zahlenspalte wurden alle Nicht-Ziffern
entfernt; aus „bar" blieb ein leerer String, und daraus wurde die Zahl
null. Die Zahlungsfrist hätte auf 0 Tagen gestanden, ohne Meldung. Jetzt
ist ein Wert ohne jede Ziffer keine Zahl, sondern ein Fehler in der
Vorschau.

*Ein plausibler Vorschlag ist schlimmer als keiner.* Die erste Fassung
ordnete die Spalte „Adresse1" dem Feld „Zuhanden" zu und liess die Strasse
leer — weil ein Alias („zuhanden/adresse 1") die Spalte zu sich zog und die
Ähnlichkeitsregel in beide Richtungen suchte. Die Regel heisst jetzt: Der
**Spaltenname fängt mit dem Alias an**. Mit der alten Regel fiel auch
„Vorname" unter den Alias „name".

Gefunden wurden beide mit einer nachgebauten Comatic-Datei gegen die reine
Logik — Trennung von Strasse und Hausnummer, Zahlen- und Ja/Nein-Erkennung,
Doppel in der Datei, Doppel im Bestand, CSV mit Semikolon und
Windows-Umlauten, Eindeutigkeit mitgebrachter Schlüssel.

**Was der erste Lauf mit echten Daten zeigte.** Der Import fand weniger
als die Hälfte der bestehenden Adressen wieder. Zwei Ursachen, beide in
der Vergleichsform:

*Die PLZ war Teil des Schlüssels.* Ein Drittel des Bestands hat gar
keine. Jede dieser Adressen wäre ein zweites Mal angelegt worden,
obwohl der Name auf das Zeichen genau stimmte. Ein Feld, das auf einer
Seite leer ist, darf einen Treffer nicht verhindern — es darf ihn nur
entscheiden, wenn es etwas zu entscheiden gibt. Die PLZ kommt jetzt
erst zum Zug, wenn mehrere bestehende Adressen gleich heissen.

*Umlaut gegen Umschrift.* Ein System schreibt „Grüninger AG", das
andere „Grueninger AG". Die erste Fassung entfernte nur den Akzent:
„gruninger" gegen „grueninger". Jetzt werden ä/ö/ü/ß ausgeschrieben und
erst dann die übrigen Akzente entfernt.

Dazu zwei Dinge, die am Schreibtisch nicht zu finden waren: Eine Zeile,
die angelegt wird, obwohl etwas **ähnlich** heisst, trägt den Verdacht
jetzt in der Vorschau — raten wäre schlimmer, schweigen auch. Und eine
bestehende Adresse bekommt höchstens **eine** Zeile der Datei; sonst
überschreibt beim Aktualisieren die zweite die erste.

**Was der Nutzer daraufhin verlangt hat**, und was daraus geworden ist:
Die Prüfung soll die Unterschiede zeigen, und er will entscheiden, was
bleibt. Umgesetzt als aufklappbare Gegenüberstellung je Zeile — links
der Wert in ArcoTime, rechts der aus der Datei, daneben die Wahl, mit
der Datei als Vorgabe. Dazu das kombinierte Feld „PLZ und Ort (eine
Spalte)", weil Comatic beides in einem führt, und ein Häkchen, mit dem
der mitgebrachte Adress-Schlüssel nur zum **Wiedererkennen** dient,
ohne gespeichert zu werden — das ist der Fall, wenn in der Buchhaltung
die ArcoTime-Nummer als Fremdreferenz steht.

**Der zweite Lauf mit echten Daten zeigte dann die Grenze des
Entwurfs.** Ein Schalter für die ganze Datei ist zu grob. Zwei Sorten
Zeilen waren damit nicht zu bedienen: die als „ähnlich" erkannten, die
ArcoTime anlegen wollte, obwohl die bestehende anzupassen wäre — und
die erkannten, die auf „übergehen" standen, ohne dass sich gerade diese
eine doch übernehmen liess.

Die Entscheidung steht deshalb jetzt **je Zeile**: eine Auswahlliste mit
*neu anlegen*, *übergehen*, *anpassen* — und bei *anpassen* die Frage,
welche bestehende Adresse gemeint ist (erst die vorgeschlagenen, dann
der ganze Bestand). Der Plan wird danach auf dem Server neu gerechnet,
nicht im Browser: Eine Zusammenfassung, die der Browser selbst
zusammenzählt, wäre ein zweites Programm mit demselben Namen.

Der Satz, der dahintersteht und über diesen Import hinausgeht: **Ein
echter Bestand ist nicht einheitlich.** Eine Einstellung für alle
zwingt den Anwender, die Datei so lange nachzubearbeiten, bis sie zur
Einstellung passt — also genau die Arbeit zu tun, die das Werkzeug
abnehmen sollte.

**Dritte Runde, drei Befunde aus dem Gebrauch.** Die Auswahlliste je
Zeile führte den ganzen Adressbestand — bei einer Zeile mit klarem
Treffer sind 499 von 500 Einträgen offensichtlich falsch. Jetzt stehen
dort nur die Adressen, die in Frage kommen, und ein Eintrag „andere
Adresse suchen …" öffnet ein Suchfeld. *Eine Liste beantwortet eine
Frage, die niemand gestellt hat; eine Suche beantwortet die, um die es
geht.*

Zweitens sprang eine gerade bearbeitete Zeile an eine andere Stelle,
weil sich durch die Entscheidung ihre Art geändert hatte. Die
Reihenfolge wird jetzt beim ersten Prüfen festgelegt und bleibt dann
stehen.

Drittens, auf Wunsch des Nutzers: Sortiert wird nach
**Entscheidungsbedarf**, nicht nach der Art. Oben die fehlerhaften, die
abweichenden und die mit Ähnlichkeitsverdacht; darunter ein Strich und
dahinter, was ohne Rückfrage durchläuft. Eine neue Adresse mit einer
ähnlich heissenden im Bestand ist eine Frage, eine neue ohne Verdacht
nicht — diesen Unterschied macht die Art allein nicht sichtbar.

Der Strich musste dabei mit eingefroren werden. Neu gezogen wanderte er
durch eine Liste, die sich nicht mehr bewegt, und stand dann mitten in
ihr, ohne etwas zu trennen. Gefunden beim Nachklicken, nicht beim
Schreiben.

Die Lehre ist dieselbe wie im August: **Am Gerät prüfen, nicht am
Schreibtisch.** Die nachgebaute Testdatei war sauber — und genau
deshalb fand sie keinen dieser Fehler. Echte Stammdaten sind lückenhaft
und uneinheitlich geschrieben; das ist ihre Normalform, nicht ihr
Ausnahmefall.

**Nebenbei behoben:** Auf der Seite Neuigkeiten blieb bei zwanzig Einträgen
das Etikett leer. In `releases.json` standen die Typen „behoben" und
„geaendert", die es im Code nie gab — `RELEASE_TYP_LABEL` kennt nur `neu`,
`verbessert` und `fix`. Ein Nachschlagen, das `undefined` liefert und
nichts sagt, ist dieselbe Art Fehler wie die 1000-Zeilen-Grenze im Kleinen.

---

## 9. Was am 02.01.2027 entstanden ist: wie es bei 10'000 Adressen aussieht

Frage des Nutzers nach dem ersten echten Import: 27 Adressen stehen in
der Liste, und der Wechsel von einer zur anderen dauert schon einen
Moment. Wie ist das bei 10'000 Kunden?

**Gemessen zuerst.** Eine Abfrage an die Datenbank in Zürich kostet
rund **35 ms**, und zwar fast nur Laufzeit: Die Liste aller Adressen
dauert genauso lang wie die Abfrage einer einzigen. Bei dieser
Datenmenge arbeitet die Datenbank nicht, sie antwortet nur.

Damit ist der spürbare Moment erklärt – und es ist nicht die
Datenmenge, sondern die **Zahl der Abfragen hintereinander**. Die
Navigationsleiste lud Nachfrist, Wiedervorlagen, offene Rapporte und
laufenden Timer nacheinander, obwohl keine von der anderen abhängt; die
Adressmaske holte Adresse, Ortsebene und Liste ebenfalls nacheinander.
Sieben Wartezeiten, wo drei genügen.

| | Median je Adresswechsel |
|---|---|
| vorher | 459 ms |
| nachher | 365 ms |

Gemessen über acht Adressen auf dem Entwicklungsserver, zweiter
Durchgang ohne Kompilierung. Im Betrieb ist beides schneller, das
Verhältnis bleibt.

**Was mit dem Bestand wirklich wächst**, und was deshalb behoben wurde:

*Es gab keinen Index für die Sortierung.* `kunden` hatte nur
`idx_kunden_organisation(organisation_id)`. Jede Liste sortiert nach
`name`, also holte Postgres alle Adressen des Mandanten, sortierte sie
und nahm die ersten 300 – bei jedem Klick. Bei 27 Zeilen ist das
nichts, bei 10'000 ein Sortierlauf über 10'000 Zeilen, immer wieder.
Migration 0089 legt `(organisation_id, name)` an, dasselbe für die
Aufträge.

*Die ganze Adressliste `/kunden` las ohne Grenze.* Das ist der
1000-Zeilen-Fehler vom 26.12.2026, hier übersehen. Bei 1200 Adressen
hätten 200 gefehlt, ohne dass die Liste es sagt. Jetzt wird geblättert
(`alleZeilen`), womit auch die Sortierung in der Anwendung wieder
stimmt – sie setzt voraus, dass alles geladen ist.

*Die Liste links zeigt die gewählte Adresse immer.* Sie ist auf 300
begrenzt, was richtig ist – aber wer eine Adresse öffnet, die
alphabetisch dahinter liegt oder von der Suche ausgeschlossen wird, sah
links nicht mehr, wo er steht. Jetzt wird sie vorangestellt, und
darunter steht „300 von 10'240 – für die übrigen oben suchen".

**Warum der Prüfer das nicht gefunden hat.** `scripts/abfragen-pruefen.mjs`
bewertet eine unbegrenzte Abfrage nach der Zeilenzahl, die heute in der
Tabelle steht – ausdrücklich, um keine Handliste „das wächst, das
nicht" zu pflegen. `kunden` hat über beide Mandanten 39 Zeilen, also
galt die Stelle als unbedenklich.

Die Annahme stimmt in einem laufenden System nicht: Die Zeilenzahl von
heute sagt nichts über den ersten Kunden mit zehntausend Adressen. Der
Prüfer kann das nicht wissen – aber er darf keine Entwarnung geben, die
er nicht geben kann. Er meldet die übrigen Fundstellen jetzt als das,
was sie sind: klein heute, nicht geprüft für morgen.

### Der Lasttest, 10'000 Adressen

Ausgeführt am 02.01.2027 mit `scripts/adresslast.mjs --anlegen
--adressen 10000`, gemessen mit echter Anmeldung und gegen einen
Produktionsbuild, nicht gegen den Entwicklungsserver.

| | 12 Adressen | 10'000 Adressen |
|---|---|---|
| Liste links (300, nach Name) | 38 ms | **41 ms** |
| Eine Adresse lesen | 36 ms | 35 ms |
| Adresswechsel, ganze Maske | 365 ms | **364 ms** |
| Zählung (count exact) | 36 ms | 91 ms |

**Die Detailmaske wird nicht langsamer.** 364 gegen 365 ms – der
Unterschied liegt im Rauschen. Mit dem Index aus 0089 liest Postgres
die ersten 300 Zeilen aus der fertigen Reihenfolge, statt 10'000 zu
sortieren; die Datenmenge dahinter spielt keine Rolle mehr.

Damit ist auch die Frage nach den RLS-Regeln beantwortet, jedenfalls
hier: `current_organisation_id()` wird unverpackt aufgerufen, also je
Zeile – aber der Index begrenzt die gelesenen Zeilen auf 300, und 300
Aufrufe kosten nichts. Das Verpacken in `(select …)` bleibt richtig,
ist aber kein dringender Fall mehr. Wo eine Abfrage viele Zeilen lesen
MUSS, kann es wieder einer werden.

**Die ganze Liste /kunden war der eigentliche Befund.** Sie lädt alles,
damit die Sortierung in der Anwendung stimmt – bei 10'000 Adressen
waren das **7,7 MB und 1,3 Sekunden**. Im Büro merkt man das, auf einer
Baustelle über Mobilfunk ist es keine Liste mehr, sondern eine
Wartezeit.

Eingezogen wurde deshalb eine Obergrenze von 2000 Zeilen, **sichtbar**:
Über der Liste steht „2'000 von 10'000 Einträgen – die ersten nach
Name. Sortieren und Spaltenwahl wirken nur auf diese 2'000." Damit sind
es **1,5 MB und 0,45 s**, und bei jedem realistischen Bestand eines KMU
ändert sich nichts.

Dafür hat `alleZeilen` eine zweite Betriebsart bekommen: `kappenBei`
gibt zurück, was geladen wurde, plus `gekappt: true`. Ausdrücklich
etwas anderes als `hoechstens`, das mit einem Fehler abbricht – und mit
der Pflicht verbunden, das Kappen in der Maske sichtbar zu machen. Ohne
diese Pflicht wäre es genau die stille Kürzung, gegen die es den Helfer
gibt.

**Offen und bewusst zurückgestellt:** Eine echte Seitenblätterung mit
Sortierung in der Datenbank wäre die saubere Lösung für /kunden. Sie
ändert, wie die Liste bedient wird – eine Entscheidung, keine
Korrektur. Entschieden am 02.01.2027: bleibt so, bis ein Betrieb
wirklich so viele Adressen hat.

### Filter und Excel-Export an der Adressliste

Gewünscht am 02.01.2027, am selben Tag umgesetzt.

**Filter je Spalte** mit drei Zuständen: alle, nur mit, nur ohne.
Keine Abfragesprache – die Frage aus dem Betrieb lautet „wen können
wir anschreiben und wen nicht", und darauf antworten drei Zustände.
Gefiltert wird in der DATENBANK, nicht in der geladenen Liste: Die
Liste hört bei 2000 Zeilen auf, ein Filter darüber fände nur die
Lücken unter den ersten 2000 und behauptete, das seien alle.

Dafür nennt eine Listenspalte jetzt ihr Datenbankfeld (`feld`) und
dessen Art (`feldTyp`). Die Art ist nicht Zierde: „ohne Wert" heisst
bei Text *null oder leer*, bei einer Zahl *null oder 0* – und `<> ''`
auf einer Zahlenspalte weist Postgres ab. Beim Prüfen gegen die
Datenbank gefunden, bevor es jemand in der Maske fand.

**Der Excel-Export** nimmt die SICHTBAREN Spalten (sonst müsste man in
Excel wieder löschen) und ALLE Zeilen, die die Filter treffen – auch
die, die die Anzeige abschneidet. Eine Anzeige darf abschneiden,
solange sie es sagt; eine Datei darf es nicht, denn sie wird
weitergereicht und niemand sieht ihr an, dass etwas fehlt.

Spaltenkatalog und Abfrage liegen jetzt je in einer Datei, die Liste
und Export gemeinsam nutzen. Zwei fast gleiche Abfragen driften
auseinander – man setzt einen Filter auf der Seite und vergisst ihn im
Export, und beides sieht für sich plausibel aus.

Geprüft mit zwei Anmeldungen und zwei Mandanten: Spaltenauswahl und
Zeilenzahl der erzeugten Datei stimmten mit dem Bildschirm überein
(Kopfzeile aus der xlsx gelesen, nicht geglaubt), und fünf
Filterkombinationen wurden gegen eine Zählung in der Datenbank
gegengeprüft.

**PLZ von – bis und Ortsauswahl** kamen am selben Tag dazu
(Migration 0090). Die PLZ wird über eine zweite, von der Datenbank
gepflegte Spalte `plz_zahl` verglichen: `plz` bleibt Text wegen
führender Nullen und Formaten wie „A-6900", aber ein Textvergleich
stellt „79576" vor „8001". Die Ortsliste kommt aus
`orte_der_organisation()`, AUSDRÜCKLICH ohne `security definer` – mit
`definer` wäre es eine Liste aller Ortschaften aller Betriebe.

Beim Prüfen mit echter Anmeldung fielen zwei Fehler auf, beide in der
Umwandlung der Eingabe in eine Zahl. Buchstaben im Feld wurden zu
`Number("")` = **0**: Die Liste sortierte alle Adressen ohne PLZ aus
und behauptete im Hinweis trotzdem „PLZ ab abcd". Und zwanzig Ziffern
im Feld ergaben eine Zahl, die nicht in ein `int` passt – der
Postgres-Fehler stand für alle sichtbar in der Maske. `bereichsende()`
in `src/lib/filter-bereich.ts` erledigt beides: nur Ziffern, höchstens
neun (dieselbe Grenze wie die Datenbankspalte), ohne Ziffer gar kein
Filter. Eigenes Modul, weil Server UND Filterfenster es brauchen und
`listen-spalten` den Supabase-Server mitzieht.

Gegengeprüft gegen eine Zählung in der Datenbank: 4000–4999 = 21,
ab 8000 = 3, ab 4400 = 20, Ort Oftringen = 1, ohne PLZ = 1, ohne Ort
= 1, und drei Filter zugleich (PLZ-Bereich, Ort, mit E-Mail) = 3.

**Aus der Rückmeldung vom selben Tag** kamen drei Änderungen. Der
Knopf hiess „Alle Filter weg", der Link über der Liste „Filter weg" –
beides jetzt „entfernen". Die beiden PLZ-Felder waren unkontrolliert
(`defaultValue`), und React schreibt einen solchen Wert nach dem
ersten Zeichnen nicht mehr neu: „Alle Filter entfernen" nahm den
Filter weg, liess die Zahlen aber stehen, bis man das Fenster schloss
und wieder öffnete. Ein Anzeigefehler, aber die Maske behauptete
damit einen Filter, den die Liste nicht hatte.

Und die Auswahlliste bekommt ab zwölf Werten ein **Suchfeld**
darüber. Mit siebzehn Orten geht es ohne; mit dreihundert sucht man
durch Scrollen. Das Feld grenzt die LISTE ein, nicht die Daten, und
steht deshalb nicht in der Adresse. Der gewählte Wert bleibt immer in
der Liste, auch wenn die Suche ihn nicht trifft – sonst stünde im
Feld nichts, während daneben gefiltert ist.

Geprüft mit beiden Mandanten: Arcos Group (17 Orte) bekommt das
Suchfeld, Demo AG (6 Orte) nicht; „Alle Filter entfernen" leert die
PLZ-Felder jetzt sofort, ohne das Fenster zu schliessen.

Ein Nachtrag aus der Benutzung: Die aufgeklappte Liste hing an
„mehr als ein Treffer". Sie stand also offen, solange die Suche
mehrdeutig war, und klappte zu, sobald sie eindeutig wurde – genau
im nützlichsten Augenblick musste man ein zweites Mal hineinklicken.
Jetzt bleibt sie offen, solange gesucht wird (mindestens zweizeilig,
weil `size={1}` wieder wie ein zugeklapptes Feld aussieht), und
bleibt genau einer übrig, setzt ihn die Eingabetaste. Bei mehreren
Treffern tut sie nichts.

Gegengeprüft mit echter Anmeldung bei Arcos Group, jede Zahl gegen
die Datenbank: „Si" → Sissach (2), Liste offen, Eingabetaste setzt
den Filter, 2 Einträge. „kinden" → Gelterkinden (3) und Känerkinden
(3), Eingabetaste tut nichts. „ting" → Itingen (1), ein Klick
genügt, 1 Eintrag. „xyz" mit gewähltem Ort → der gewählte bleibt
stehen, Hinweis darunter; ohne gewählten Ort bleibt die Liste
zugeklappt statt leer offen.

---

## 10. Wie wir arbeiten

- **Deutsch überall** – Variablen, Funktionen, Routen, Spalten, Commit-Texte.
- **Kommentare erklären das Warum**, gern mit dem Vorfall, der zur Entscheidung
  führte. Ein Kommentar, der nur wiederholt was dasteht, ist wertlos.
- **Migrationen führt der Nutzer selbst aus** und meldet zurück; danach wird geprüft.
- **Nach jeder Änderung:** `npx tsc --noEmit`, `npm run lint`, `npm run build`,
  Commit, Push. Release-Eintrag in `src/content/releases.json` und Hilfeartikel in
  `src/content/hilfe/` gehören dazu, ungefragt.
- **Prüfen statt annehmen – mit dem richtigen Werkzeug.** Der Dienstschlüssel umgeht
  RLS und taugt nicht für Sichtbarkeitsfragen; dafür gibt es
  `scripts/mandanten-pruefen.mjs`. Listen über „alle Mandantentabellen" kommen aus
  dem Postgres-Katalog, nie aus einer Aufzählung im Code.
- **Eine Prüfung, die still nichts findet, ist schlimmer als keine.** Werkzeuge
  brechen ab, statt eine unvollständige Vorschau zu zeigen. Ein neuer Prüfer
  wird gegen den Stand geprüft, in dem der Fehler noch drinsteckt – sonst weiss
  niemand, ob „keine Beanstandungen" etwas bedeutet.
- **Ein erkannter Fehler wird ganz behoben, nicht dokumentiert.** Anweisung des
  Nutzers vom 22.08.2026, ausdrücklich als unumstössliche Regel: Wenn etwas
  falsch ist — ein falscher Tabellenname, ein falsches Wort, eine falsche
  Zuordnung —, dann wird **alles** angepasst, statt den Fehler stehen zu lassen
  und ihn zu erklären. „Solche Dinge sind für mich ein absolutes no go und
  höchst unprofessionell." Der Umfang der Änderung ist kein Argument dagegen;
  es gibt zwei Datenbanken und nur Testdaten. Notfalls werden Bewegungsdaten
  gelöscht, umgestellt und neu erfasst.
  *Erster Anwendungsfall, umgesetzt am 22.08.2026 (Migration 0078):
  `dienstleistungen` → `artikel`, `dienstleistungsklassen` → `artikelklassen`,
  weil die Tabelle längst auch Material, Spesen und Anfahrt enthält.*
- **Beim Umbenennen einer Tabelle oder Spalte auch `pg_proc` und die Sichten
  prüfen.** Postgres benennt beim `alter table … rename` alles mit, was an der
  Tabelle HÄNGT — Fremdschlüssel, Indizes, RLS-Regeln, Trigger. Es benennt
  nichts mit, was den alten Namen im **Text** trägt: Ein Funktionskörper ist
  eine Zeichenkette. *Gelernt am 23.08.2026: 0078 hat Tabellen, Spalten,
  Bedingungen, Indizes, Regeln und Trigger nachgezählt und „kein
  dienstleistung mehr im Schema" gemeldet — der Preis-Trigger war trotzdem
  kaputt, und das Anlegen jeder Position schlug fehl. Eine Prüfung, die an der
  falschen Stelle nachzählt, ist schlimmer als keine: Sie erzeugt Zutrauen.*
  Der Abgleich steht als Muster in `0082_funktionskoerper_nachziehen.sql`.
- **Bei fachlichen Regeln (Recht, Buchhaltung, HR) nicht raten, sondern fragen.**
- **Jede Arbeitsmaske wird beim Anfassen gegen `docs/masken-leitlinie.md`
  geprüft.** Kein Scrollen auf der Seite, Liste links und Detail rechts,
  Nebensächliches in Reitern, und jeder Knopf sagt, was er speichert. Für
  Einstellungsmasken gilt das bewusst nicht – dort ist Länge in Ordnung.

### Nützliche Befehle

```bash
node --env-file=.env.local scripts/mandanten-pruefen.mjs          # Mandantentrennung
node --env-file=.env.local scripts/mandant-loeschen.mjs "Name"    # Probelauf
node --env-file=.env.local scripts/dokumente-pruefen.mjs          # Dateien vs. Zeilen
node --env-file=.env.local scripts/standorte-pruefen.mjs          # Ortsebene (0076/0077)
node scripts/formulare-pruefen.mjs                                # verschachtelte <form>
node scripts/zeitzone-pruefen.mjs                                 # Serverzeit statt Schweizer Zeit
node --env-file=.env.local scripts/abfragen-pruefen.mjs           # Abfragen über 1000 Zeilen, fehlende Tabellen
node --env-file=.env.local scripts/lastprobe.mjs --anlegen        # Mandant mit echter Datenmenge
node --env-file=.env.local scripts/adresslast.mjs --anlegen      # Mandant mit vielen Adressen
node scripts/datenmodell-diagramm.mjs ziel.pdf                    # A3-Datenmodell
python3 scripts/testprotokoll.py ziel.xlsx                        # Testprotokoll
bash scripts/dokumente-erzeugen.sh "$ONEDRIVE/ArcoSoftware"       # Doku und Flyer
find .next -name "* [0-9].*" -delete                              # OneDrive-Kopien vor tsc
```

---

## 11. Was offen ist

**Zurückgestellt am 21.08.2026: Phase 13 (Angebote, Lieferscheine, Lager).**
Die Ideensammlung (`phase13-angebote-ideen.md`) und die Comatic-Analyse
(`phase13-comatic-analyse.md`) bleiben als Grundlage für die Wiederaufnahme
liegen. Die Erkenntnis daraus, die schon heute gilt: **Das Datenmodell muss
offen bleiben** – für neue Module wie für Erweiterungen im Basispaket. Konkret
heisst das: Handlisten abbauen (Modulpreise, Protokoll-Tabellenliste,
Dokumentbereiche), Module generisch abrechnen statt namentlich, und bei jeder
neuen Tabelle die Fragen stellen, die 0063/0064 beantwortet haben (Kommt sie
in Export und Löschung von selbst mit? Was passiert beim Löschen des Bezugs?).

**Als Nächstes**
0. **Eine Lizenz, zwei Personen — die Lücke schliessen.** Aufgefallen dem
   Nutzer am 23.08.2026 beim Testen: Ein Konto lässt sich gleichzeitig auf
   mehreren Geräten benutzen. Ein Einmannbetrieb kann damit eine Lizenz
   buchen, während der Monteur mit dem Handy arbeitet und das Büro am PC —
   zwei Personen, eine Lizenz. Vertraglich ist es schon verboten (AGB Ziffer
   4: „Eine Lizenz ist einer Person zugeordnet und darf nicht von mehreren
   Personen gleichzeitig genutzt werden"), technisch verhindert es nichts.

   Der Konflikt, der die Lösung schwierig macht: **Dieselbe Person auf zwei
   Geräten ist der Normalfall, den wir gerade absichtlich gebaut haben** —
   Handy unterwegs, Bildschirm im Büro. Wer parallele Sitzungen einfach
   sperrt, trifft den ehrlichen Anwender und lässt den unehrlichen ein Gerät
   abmelden. Mit Sicherheit unterscheiden lassen sich die zwei Fälle nicht;
   es gibt nur Anzeichen (gleichzeitige Aktivität von verschiedenen Netzen,
   verschiedene Geräteklassen zur selben Minute, zwei laufende Timer wären
   ohnehin schon durch die Datenbank gesperrt).

   Wege, die zu prüfen sind:

   | Weg | Wirkung | Preis |
   |---|---|---|
   | Nur eine Sitzung je Konto, neue Anmeldung wirft die alte hinaus | wirksam | trifft den ehrlichen Zwei-Geräte-Nutzer täglich |
   | Gleichzeitige Aktivität messen und dem Admin zeigen | weich, keine Sperre | wer es darauf anlegt, ignoriert den Hinweis |
   | Nach gleichzeitigen Sitzungen abrechnen statt nach Konten | wirksam und ehrlich | Preismodell ändert sich |
   | Zweite Lizenz billig genug machen (Büro-Zugang) | der Anreiz verschwindet | Umsatz je Betrieb sinkt, Zahl der Betriebe steigt |
   | Hinweis in der Anwendung plus Auswertung für Arcos | Abschreckung | keine Durchsetzung |

   Meine erste Einschätzung, zu bestätigen: **messen, zeigen, und einen
   günstigen zweiten Zugang anbieten** — Sperren löst das Problem auf dem
   Papier und schafft ein grösseres im Alltag. Vorher braucht es aber Zahlen:
   Wie oft kommt gleichzeitige Nutzung von verschiedenen Netzen überhaupt
   vor? Diese Messung ist der erste Schritt und kostet nichts.

1. **Bestehenden Mandanten auf ein bezahltes Abo umstellen.** Der Checkout legt heute
   immer eine neue Organisation an – ein Testkunde, der bezahlen will, müsste von
   vorn anfangen.

**Danach**
2. **Import/Wiederherstellung aus dem Vollexport.** Anforderungen aus dem Szenario des
   Nutzers: alles oder nichts in einer Transaktion; fehlende Konten zuerst neu
   anlegen und alle Verweise darauf umschreiben; vorher zeigen, was dabei verloren
   geht (ein Zurücksetzen ist selbst eine Löschung). Die Dateien gehören dazu –
   `dokumente.json` im ZIP hält die Zuordnung fest.
3. **Dokumente einer gelöschten Anfrage oder eines gelöschten Rapports.**
   `dokumente.bezug_id` trägt keinen Fremdschlüssel (die Ablage ist polymorph),
   also bleiben die Dokumente stehen, wenn ihr Bezug gelöscht wird. In der
   Anwendung sieht sie danach niemand; im Export landen sie unter „Ohne
   Zuordnung", und beim Löschen des Mandanten gehen sie mit. Kein Datenverlust,
   aber unaufgeräumt – in der Demo AG betrifft es fünf Dateien.
4. *(erledigt am 23.08.2026)* Die Word-Dokumentation liegt jetzt als
   Markdown im Repo (`docs/projektdokumentation.md`, `docs/flyer.md`) und
   wird mit `bash scripts/dokumente-erzeugen.sh` erzeugt. Der Grund für den
   Umbau steht im Skript: Eine Doku, die man nicht neu erzeugen kann, ist
   nach der dritten Migration falsch – genau deshalb stand sie sieben Tage
   still.
5. *(erledigt am 23.08.2026)* **Stripe-Webhook der Sandbox.** Stripe meldete
   gescheiterte Testmodus-Ereignisse an `arco-time.vercel.app`. Beim Nachsehen
   im Dashboard kam heraus, dass es **zwei getrennte Testumgebungen** gibt: den
   klassischen Test-Modus des Hauptkontos (`acct_1U3KZY…`, Webhook-Liste leer,
   mit v1 und v2 nachgefragt) und eine **eigene Sandbox „Arcos Group GmbH
   Sandbox"** (`acct_1U3KZk…`). Nur dort lag der Endpunkt.

   Gefunden: Ziel `fascinating-splendor` (`we_1U3MkO…`) auf
   `arco-time.vercel.app/api/webhooks/stripe`, aktiv, **6 von 6 Übermittlungen
   gescheitert (100 %)**, und zwar auf genau den vier Ereignissen, die der Code
   verarbeitet: `checkout.session.completed`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.

   Das war also kein vergessener Müll, sondern der bewusst eingerichtete
   Sandbox-Zwilling des Live-Webhooks. Scheitern musste er trotzdem: Er hat ein
   eigenes Signatur-Geheimnis, die Auslieferung hinter dieser Adresse prüft
   aber mit dem **Live**-Geheimnis.

   **Deaktiviert statt gelöscht** — die Fehlversuche und die Mails hören auf,
   die Einrichtung (vier Ereignisse, Geheimnis, Adresse) bleibt für den Tag, an
   dem es eine eigene Sandbox-Auslieferung mit eigener Datenbank gibt. Löschen
   hätte bedeutet, das später neu aufzusetzen.

   Live gegengeprüft: Ziel **ArcoTime Produktion** auf
   `arcotime.ch/api/webhooks/stripe`, aktiv, **Fehlerquote 0 %**.

   Offen bleibt die Ursache dahinter, und sie hat einen eigenen Namen weiter
   unten: Entwicklung, Vorschau und Betrieb teilen dieselbe Datenbank. Solange
   das so ist, kann es keine Sandbox-Auslieferung geben, die Testkäufe
   verarbeitet, ohne Testdaten in den Betrieb zu schreiben.
6. **Sicherheitsdatenblatt (TOM)** – vom Nutzer gewünscht, nachdem ein Kunde
   mit sensiblen Personendaten nach einer eigenen Datenbank je Mandant gefragt
   hat. Entschieden ist: gemeinsame Datenbank als Regel, dedizierte Datenbank
   gegen Aufpreis auf Wunsch. Das Blatt hält die Massnahmen fest und läuft
   künftig wie die übrigen Dokus mit.
7. **Die Ortsebene auf dem Handy.** Die neue Kundenmaske bricht das
   Nebeneinander noch nicht in ein Nacheinander um – auf dem Tablet im
   Querformat geht sie, auf dem Telefon nicht. Steht in
   `docs/masken-leitlinie.md` als nächster Schritt an dieser Maske.
8. DMARC um `rua=` ergänzen · anwaltliche Durchsicht der Rechtstexte · DNS-Wildcard
   löschen · Preview-Deployments auf die Stripe-Sandbox umstellen.
6. Optional: Video fürs Schaufenster (Bildschirmaufnahmen macht der Nutzer, Drehbuch
   und Einbau kommen von hier).

**Bekannte Grenzen, kein Fehler**
- Eine E-Mail-Adresse gehört zu genau einem Betrieb. Ein Treuhänder für zwei Kunden
  braucht heute zwei Adressen. Mehrfachzugehörigkeit ist bewusst nicht gebaut.
- Die Nur-Lese-Sperre der Nachfrist wirkt in der **Anwendung**, nicht in der
  Datenbank.
