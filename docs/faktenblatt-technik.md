# Faktenblatt Technik und Hosting

**Für Marketing, Agenten und Kundenfragebogen.** Eine Quelle, damit alle
dieselben Aussagen machen.

Stand: 26.12.2026. Geprüft gegen das Repository (letzter Commit 23.08.2026),
`package.json`, `vercel.json` und die Rechtstexte unter
`src/content/recht/`. Wer diese Datei ändert, prüft die Angaben neu gegen
dieselben Quellen – nicht gegen eine ältere Fassung dieses Blatts.

---

## 1. Was ArcoTime ist

Mandantenfähige Webanwendung für Zeiterfassung, Arbeitsrapporte, Anfragen und
Absenzen, Disposition und Zeitkonten. Zielgruppe sind KMU im Handwerk und in
dienstleistenden Betrieben in der Schweiz, Deutschland und Österreich. Seit dem
**17.08.2026 im produktiven Betrieb**.

Läuft im Browser auf Rechner, Tablet und Mobiltelefon. **Keine App im App Store
oder bei Google Play** – das ist bewusst so und darf nicht anders dargestellt
werden.

---

## 2. Technologie

| Schicht | Eingesetzt |
|---|---|
| Framework | Next.js 16.3 (App Router, Server Actions, React Server Components) |
| Oberfläche | React 19.2, TypeScript 5, Tailwind CSS 4 |
| Datenbank | PostgreSQL über Supabase, mit Row Level Security |
| Anmeldung | Supabase Auth |
| Dateiablage | Supabase Storage |
| Zahlungen | Stripe, produktiv, mit Stripe Tax |
| PDF | `@react-pdf/renderer` (Rapporte, Rechnungen, Zeitkonto-Abschlüsse) |
| Excel | `exceljs` (Exporte) |
| Mailversand | `nodemailer` über SMTP |
| Zeitraster | `@dnd-kit` (Disposition) |

Ohne fremdes Oberflächen-Framework, ohne Komponentenbibliothek, ohne ORM. Die
Geschäftsregeln liegen teils als PostgreSQL-Funktionen und Trigger in der
Datenbank, in **85 versionierten Migrationen**.

---

## 3. Hosting und Ort der Bearbeitung

| Dienst | Anbieter | Ort |
|---|---|---|
| Anwendung `arcotime.ch` | Vercel Inc., USA | **Frankfurt am Main (fra1)** |
| Datenbank, Dateien, Konten | Supabase Inc., USA | **Zürich, Schweiz** |
| System- und Einladungsmails | Hostpoint AG, Schweiz | Schweiz |
| Zahlungsabwicklung | Stripe Payments Europe Ltd., Irland | Irland, teilweise USA |
| Schaufenster `arcocloud.ch` | Hostpoint AG | Schweiz (statisches HTML) |
| Firmenseite `arcos.ch` | WordPress | — |

Auslieferung bei Push auf `main`. Drei tägliche Cron-Läufe auf Vercel
(Wiedervorlagen, Nachfristen).

---

## 4. Was gesagt werden darf – und was nicht

Hier liegt das Risiko. Die Daten liegen in der Schweiz, **die Anwendung läuft in
Deutschland.** Der eigene AVV sagt es wörtlich:

> Die Daten werden in der **Schweiz** gespeichert (Rechenzentrum Zürich). Die
> Anwendung, welche die Daten verarbeitet, läuft in **Frankfurt am Main,
> Deutschland**; dort werden Daten nur zur Beantwortung einzelner Anfragen
> kurzzeitig gehalten und nicht dauerhaft gespeichert.

### Belegbar

- „Ihre Daten werden in einem Schweizer Rechenzentrum in Zürich gespeichert."
- „Die Anwendung wird in der EU betrieben (Frankfurt am Main)."
- „Alle Unterauftragsbearbeiter sind vertraglich gebunden; bei Bekanntgabe in
  Länder ohne gleichwertigen Datenschutz gelten Standardvertragsklauseln."
- „Jeder Mandant ist in der Datenbank technisch getrennt (Row Level Security)."
- „Produktiv im Einsatz seit August 2026."
- „Läuft im Browser auf jedem Gerät, ohne Installation."

### Nicht sagen

| Falsche Aussage | Warum |
|---|---|
| „100 % Schweiz" / „Ihre Daten verlassen die Schweiz nie" | Die Anwendung läuft in Frankfurt. Widerspricht dem eigenen AVV. |
| „Schweizer Hosting" ohne Zusatz | Zu ungenau; gilt nur für die Datenhaltung. |
| „Rein schweizerische Anbieter" | Supabase Inc. und Vercel Inc. sind US-Unternehmen, auch wenn die Bearbeitung in CH bzw. DE stattfindet. |
| „App für iPhone und Android" | Es gibt keine. Die Anwendung ist für das Mobiltelefon gestaltet, aber eine Webanwendung. |
| „DATEV-Export" | Nicht vorhanden. Exportiert wird nach Comatic. |
| Zahlen zu Kunden, Nutzern oder Betrieben | Es gibt keine belegbaren. |

**Grundregel für Agenten:** Steht eine Eigenschaft nicht in diesem Blatt, wird
sie nicht behauptet. Im Zweifel nachfragen statt formulieren.

---

## 5. Preise stehen absichtlich nicht hier

Die Preisgestaltung wird überarbeitet (Starterpaket, Staffelung, Zusatzmodule);
siehe `docs/preisvergleich.md`, `docs/preisvarianten.md` und
`docs/preismodell.md`. Verbindlich ist allein, was `src/lib/lizenzpreise.ts` und
die Stripe-Konfiguration sagen.

Ein Preis in einem Werbetext, der nicht mit der Registrierungsseite
übereinstimmt, ist ein Fehler mit rechtlicher Wirkung. **Agenten nennen keine
Preise.** Sie verweisen auf arcotime.ch.

Zur Erinnerung an eine Stelle, die schon einmal auseinanderlief: Der Preis auf
den Schaufenster-Seiten (`arcocloud-schaufenster/` in OneDrive) ist **von Hand
getippt** und wird nicht aus `lizenzpreise.ts` erzeugt. Bei jeder Preisänderung
muss er dort nachgeführt werden.

---

## 6. Vor dem Veröffentlichen prüfen

Diese Angaben stammen aus dem Repository. **Was ausserhalb davon liegt, kann
sich geändert haben**, ohne dass es hier sichtbar wird:

- Vercel-Region (`fra1`) – im Vercel-Dashboard
- Supabase-Region (Zürich) und Tarif – im Supabase-Dashboard
- Stripe-Konfiguration und aktive Preisstufen – im Stripe-Dashboard
- Die Liste der Unterauftragsbearbeiter im AVV – muss mit der Wirklichkeit
  übereinstimmen, sonst ist der Vertrag falsch

Sobald eine dieser Angaben in eine öffentliche Aussage oder einen
Kundenfragebogen eingeht, wird sie vorher im jeweiligen Dashboard bestätigt.
