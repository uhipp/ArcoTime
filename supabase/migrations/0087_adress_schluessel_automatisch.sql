-- =========================================================
-- 0087  Der Adress-Schlüssel vergibt sich selbst
-- =========================================================
--
-- Beim Import der Exportdatei legt Comatic jedes Mal neue Adressen an,
-- statt den Auftrag der bestehenden zuzuordnen. Grund: Comatic gleicht
-- die Spalte "Adress-Schlüssel" gegen sein Feld Remote_ID ab. Findet es
-- eine Adresse mit derselben Nummer, hängt es den Auftrag dort an; findet
-- es keine, legt es an. Bei uns war die Spalte bei ALLEN 46 Adressen
-- leer, also fand Comatic nie etwas.
--
-- Das Feld gab es längst, an jeder nötigen Stelle: in der Kundenmaske
-- ("Externer Adress-Schlüssel"), in der Liste, in der Suche und im
-- Export. Es wurde nur nie gefüllt – von Hand füllt so ein Feld niemand.
--
-- Die Nummer ist kurz und fortlaufend, ab 10001 je Organisation. Nicht
-- die UUID der Adresse: Die hat 36 Zeichen und steht dem Anwender in
-- Comatic den ganzen Tag im Weg.
--
-- Die Spalte bleibt von Hand überschreibbar. Das ist kein Versehen: Wer
-- eine Adresse hat, die in Comatic schon eine Remote_ID trägt, muss
-- genau diese eintragen können – sonst entsteht dort noch ein Doppel.

-- ---------------------------------------------------------
-- 1) Der Zähler
-- ---------------------------------------------------------
-- Eigener Zähler statt "max + 1": Zwei gleichzeitig angelegte Adressen
-- bekämen sonst dieselbe Nummer. Dasselbe Muster wie
-- rapport_nummernkreis (0026), aus demselben Grund.
create table if not exists adress_nummernkreis (
  organisation_id uuid primary key references organisationen(id) on delete cascade,
  letzte_nummer int not null default 10000
);

alter table adress_nummernkreis enable row level security;

-- Keine Richtlinie: Die Tabelle ist Buchhaltung der Vergabe, keine
-- Anwendung greift darauf zu. Der Trigger unten läuft als security
-- definer und kommt daran vorbei.
comment on table adress_nummernkreis is
  'Fortlaufende Adress-Schlüssel je Organisation, ab 10001. Gegenstück '
  'zu rapport_nummernkreis (0026): ein Zähler statt max+1, damit zwei '
  'gleichzeitig angelegte Adressen nicht dieselbe Nummer bekommen.';

create or replace function naechster_adress_schluessel(p_organisation uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nummer int;
  v_versuche int := 0;
begin
  -- Schleife, weil ein von Hand eingetragener Schlüssel im Weg stehen
  -- kann: Wer die Remote_ID einer in Comatic bestehenden Adresse
  -- einträgt, nimmt damit eine Nummer aus unserer Reihe weg. Dann wird
  -- weitergezählt statt an der Eindeutigkeit zu scheitern.
  loop
    insert into public.adress_nummernkreis (organisation_id, letzte_nummer)
    values (p_organisation, 10001)
    on conflict (organisation_id)
      do update set letzte_nummer = adress_nummernkreis.letzte_nummer + 1
    returning letzte_nummer into v_nummer;

    exit when not exists (
      select 1 from public.kunden
       where organisation_id = p_organisation
         and adress_schluessel = v_nummer::text
    );

    v_versuche := v_versuche + 1;
    if v_versuche > 1000 then
      raise exception
        'Kein freier Adress-Schlüssel gefunden (ab %). Das deutet auf von Hand vergebene Nummern in dieser Reihe hin.',
        v_nummer;
    end if;
  end loop;

  return v_nummer::text;
end;
$$;

-- ---------------------------------------------------------
-- 2) Bestand nachziehen
-- ---------------------------------------------------------
-- Zuerst die vorhandenen Adressen, damit der Zähler danach an der
-- richtigen Stelle steht. Sortiert nach Anlagedatum: Die älteste Adresse
-- bekommt die kleinste Nummer, was beim Nachschauen hilft.
do $$
declare
  v_org record;
  v_adresse record;
  v_nummer int;
  v_gesamt int := 0;
begin
  for v_org in select id from organisationen loop
    -- Startwert: der höhere von Zählerstand und grösster bereits
    -- vergebener Nummer. Sonst erzeugt der erste Lauf eine Nummer, die
    -- jemand von Hand schon eingetragen hat.
    v_nummer := greatest(
      coalesce((select letzte_nummer from adress_nummernkreis where organisation_id = v_org.id), 10000),
      coalesce((select max(adress_schluessel::int)
                  from kunden
                 where organisation_id = v_org.id
                   and adress_schluessel ~ '^[0-9]+$'), 10000)
    );

    for v_adresse in
      select id from kunden
       where organisation_id = v_org.id
         and adress_schluessel is null
       order by created_at, id
    loop
      v_nummer := v_nummer + 1;
      update kunden set adress_schluessel = v_nummer::text where id = v_adresse.id;
      v_gesamt := v_gesamt + 1;
    end loop;

    if v_nummer > 10000 then
      insert into adress_nummernkreis (organisation_id, letzte_nummer)
      values (v_org.id, v_nummer)
      on conflict (organisation_id) do update set letzte_nummer = excluded.letzte_nummer;
    end if;
  end loop;
  raise notice '% Adressen nachgetragen.', v_gesamt;
end $$;

-- ---------------------------------------------------------
-- 3) Neue Adressen bekommen ihn automatisch
-- ---------------------------------------------------------
create or replace function setze_adress_schluessel()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Nur wenn nichts angegeben ist. Ein von Hand gesetzter Wert – etwa
  -- die Remote_ID einer Adresse, die in Comatic schon existiert – hat
  -- Vorrang.
  if new.adress_schluessel is null or btrim(new.adress_schluessel) = '' then
    new.adress_schluessel := naechster_adress_schluessel(new.organisation_id);
  end if;
  return new;
end;
$$;

drop trigger if exists kunden_adress_schluessel on kunden;
create trigger kunden_adress_schluessel
  before insert on kunden
  for each row execute function setze_adress_schluessel();

-- ---------------------------------------------------------
-- 4) Nachzählen
-- ---------------------------------------------------------
do $$
declare
  v_leer int;
  v_doppelt int;
begin
  select count(*) into v_leer
    from kunden where adress_schluessel is null or btrim(adress_schluessel) = '';
  if v_leer > 0 then
    raise exception 'Noch % Adresse(n) ohne Schlüssel.', v_leer;
  end if;

  select count(*) into v_doppelt from (
    select organisation_id, adress_schluessel
      from kunden
     group by organisation_id, adress_schluessel
    having count(*) > 1
  ) x;
  if v_doppelt > 0 then
    raise exception '% Schlüssel kommen innerhalb einer Organisation doppelt vor.', v_doppelt;
  end if;
  raise notice 'Alle Adressen haben einen eindeutigen Schlüssel.';
end $$;

-- Sichtbares Ergebnis – Notices zeigt der SQL-Editor nicht zuverlässig.
select
  (select count(*) from kunden)                                  as adressen,
  (select count(*) from kunden where adress_schluessel is not null) as davon_mit_schluessel,
  -- Nur numerische: Ein von Hand eingetragener Comatic-Schlüssel darf
  -- auch Buchstaben haben, und ::int würde daran scheitern.
  (select min(adress_schluessel::int) from kunden where adress_schluessel ~ '^[0-9]+$') as kleinster,
  (select max(adress_schluessel::int) from kunden where adress_schluessel ~ '^[0-9]+$') as groesster,
  (select count(*) from adress_nummernkreis)                     as zaehler_je_organisation;
