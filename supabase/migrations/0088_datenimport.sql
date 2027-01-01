-- =========================================================
-- 0088  Datenimport: Vorlagen und Läufe
-- =========================================================
--
-- Ein Betrieb, der zu ArcoTime wechselt, hat seine Adressen schon – in
-- der Buchhaltung, in Excel, im alten Programm. Sie von Hand abzutippen
-- ist die teuerste Stunde des ganzen Umstiegs und der häufigste Grund,
-- es sein zu lassen. Der Import nimmt eine beliebige Excel- oder
-- CSV-Datei und lässt den Anwender sagen, welche Spalte welches Feld
-- ist.
--
-- Zwei Tabellen, beide zum Zuordnungsfenster:
--
--   import_vorlagen  Die einmal getroffene Zuordnung unter einem Namen.
--                    Wer monatlich dieselbe Liste aus Comatic zieht,
--                    stellt sie nicht jedes Mal neu ein.
--
--   import_laeufe    Was ein Lauf angelegt und was er geändert hat,
--                    mit den alten Werten. Ohne das gäbe es kein
--                    Zurück, und ein Import ohne Zurück ist ein
--                    Sprung ins kalte Wasser: Die falsche Spalte ist
--                    schnell zugeordnet, und danach stehen fünfhundert
--                    Adressen falsch in der Datenbank.
--
-- Dasselbe Muster wie datenpflege_laeufe (0052), aus demselben Grund:
-- Geschützt wird nicht über Einwilligung, sondern über Rückholbarkeit.

-- ---------------------------------------------------------
-- 1) Gespeicherte Zuordnungen
-- ---------------------------------------------------------
create table if not exists import_vorlagen (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null default current_organisation_id()
    references organisationen(id) on delete cascade,
  -- Welches Ziel die Vorlage bedient ("adressen"). Die Feldliste je Ziel
  -- steht im Code (lib/import/felder.ts), nicht hier: Sie ändert sich mit
  -- der Anwendung, nicht mit den Daten.
  ziel text not null,
  name text not null,
  -- { "<Datenfeld>": "<Spaltenüberschrift der Datei>", … }
  zuordnung jsonb not null default '{}'::jsonb,
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid references profiles(id) default auth.uid(),
  unique (organisation_id, ziel, name)
);

create index if not exists idx_import_vorlagen_org
  on import_vorlagen (organisation_id, ziel, name);

alter table import_vorlagen enable row level security;

drop policy if exists "import_vorlagen_admin" on import_vorlagen;
create policy "import_vorlagen_admin" on import_vorlagen for all using (
  is_admin() and organisation_id = current_organisation_id()
) with check (
  is_admin() and organisation_id = current_organisation_id()
);

comment on table import_vorlagen is
  'Gespeicherte Feldzuordnungen des Datenimports je Organisation und '
  'Ziel. Die Feldliste selbst steht im Code.';

-- ---------------------------------------------------------
-- 2) Ausgeführte Läufe, mit Rückweg
-- ---------------------------------------------------------
create table if not exists import_laeufe (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null default current_organisation_id()
    references organisationen(id) on delete cascade,
  ziel text not null,
  dateiname text,
  ausgefuehrt_am timestamptz not null default now(),
  ausgefuehrt_von uuid references profiles(id) default auth.uid(),
  angelegt int not null default 0,
  aktualisiert int not null default 0,
  uebersprungen int not null default 0,
  -- Zeile für Zeile, was der Lauf vorgefunden hat:
  --   { "id": "…", "neu": true }                 -> Zurück heisst löschen
  --   { "id": "…", "neu": false, "werte": {…} }  -> Zurück heisst
  --                                                 zurückschreiben
  -- Die alten Werte stehen vollständig darin und nicht nur die geänderten
  -- Spalten: Welche Spalte der nächste Lauf anfasst, weiss dieser hier
  -- nicht, und eine halbe Wiederherstellung ist schlimmer als keine.
  vorher jsonb not null default '[]'::jsonb,
  rueckgaengig_am timestamptz,
  rueckgaengig_von uuid references profiles(id)
);

create index if not exists idx_import_laeufe_org
  on import_laeufe (organisation_id, ausgefuehrt_am desc);

alter table import_laeufe enable row level security;

drop policy if exists "import_laeufe_admin" on import_laeufe;
create policy "import_laeufe_admin" on import_laeufe for all using (
  is_admin() and organisation_id = current_organisation_id()
) with check (
  is_admin() and organisation_id = current_organisation_id()
);

comment on table import_laeufe is
  'Ausgeführte Datenimporte mit den Werten von vorher. Gegenstück zu '
  'datenpflege_laeufe (0052): Der Rückweg ist der Schutz, nicht die '
  'Einwilligung.';

-- ---------------------------------------------------------
-- 3) Sichtbare Bestätigung
-- ---------------------------------------------------------
-- raise notice verschluckt der SQL-Editor – deshalb ein SELECT.
select
  (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'import_vorlagen') as tabelle_vorlagen,
  (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'import_laeufe') as tabelle_laeufe,
  (select count(*) from pg_policies
    where schemaname = 'public'
      and tablename in ('import_vorlagen', 'import_laeufe')) as richtlinien;
