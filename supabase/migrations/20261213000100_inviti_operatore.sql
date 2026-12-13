-- T540 (R58): il titolare di un'officina attiva invita i suoi dipendenti con un link.
--
-- Prima i membri di un'officina li aggiungeva solo l'admin (20261114200000_sicurezza_permessi.sql §4): per
-- ogni operatore Davide doveva scrivere SQL. Ora:
-- - il titolare crea un invito con l'email del dipendente (`crea_invito_operatore`). Come per gli inviti del
--   cliente (20261010120000_inviti_cliente.sql) il database genera un codice casuale di 128 bit e ne salva
--   solo l'impronta SHA-256 (`impronta_codice`): il codice in chiaro esce una volta sola, verso l'app;
-- - il dipendente apre il link (`info_invito_operatore`, anche senza accesso), accede con l'account della
--   **stessa email, confermata** e accetta (`accetta_invito_operatore`): diventa OPERATORE dell'officina e,
--   se era CLIENTE, il suo ruolo diventa OFFICINA (un ADMIN resta ADMIN);
-- - l'invito scade dopo 14 giorni; un nuovo invito della stessa officina per la stessa email annulla quelli
--   ancora aperti; il titolare può annullarlo (`annulla_invito_operatore`). Un invito vale una volta sola:
--   riaprirlo dopo l'uso dà INVITO_GIA_USATO anche allo stesso account (se il titolare poi lo toglie dal
--   personale, l'invito vecchio non lo rimette dentro).
--
-- Chi è già membro di un'officina (qualsiasi) non accetta: GIA_IN_OFFICINA, con lo stesso lock di
-- `richiedi_affiliazione` (chiave 'richiedi_affiliazione:' || uid), così una richiesta di affiliazione e
-- un'accettazione contemporanee dello stesso account non lo mettono in due officine.
--
-- Il cambio di ruolo CLIENTE → OFFICINA passa da `proteggi_campi_riservati` con una chiave nuova,
-- `tyrecare.cambia_ruolo` (dritta T078, come `tyrecare.accetta_termini`): la funzione autorizzata la apre a
-- 'si' solo per il suo update e la richiude subito a ''. Con la chiave si accetta solo CLIENTE ↔ OFFICINA;
-- ADMIN resta bloccato anche da `proteggi_ruolo_admin`. Un update diretto del ruolo resta 42501.
--
-- Errori attesi (messaggio = chiave letta dall'app, codice P0001): OFFICINA_NON_ATTIVA, EMAIL_NON_VALIDA,
-- GIA_NEL_PERSONALE, INVITO_NON_VALIDO, INVITO_GIA_USATO, INVITO_ANNULLATO, INVITO_SCADUTO, EMAIL_DIVERSA,
-- GIA_IN_OFFICINA. Chi non è titolare dell'officina (o un invito inesistente da annullare): 42501.
--
-- Tabella nuova, una policy di lettura nuova, nuova versione di `proteggi_campi_riservati`. Nessun dato
-- esistente cambia.

-- ---------------------------------------------------------------------------------------------------
-- Tabella
-- ---------------------------------------------------------------------------------------------------

create table public.inviti_operatore (
  id uuid primary key default gen_random_uuid(),
  officina_id uuid not null references public.officine (id) on delete cascade,
  -- Sempre in minuscolo: il confronto con l'email dell'account non dipende dalle maiuscole
  email text not null check (email ~ '^[^@\sA-Z]+@[^@\sA-Z]+\.[^@\sA-Z]+$' and char_length(email) <= 254),
  codice_hash bytea not null unique,
  creato_da uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  scade_il timestamptz not null,
  usato_il timestamptz,
  usato_da uuid references public.profiles (id) on delete set null,
  annullato_il timestamptz
);

create index inviti_operatore_officina_idx on public.inviti_operatore (officina_id);

comment on table public.inviti_operatore is
  'Inviti del titolare per aggiungere un operatore all''officina. Si scrive solo dalle funzioni.';
comment on column public.inviti_operatore.codice_hash is
  'SHA-256 del codice nel link: il codice in chiaro non viene salvato.';

alter table public.inviti_operatore enable row level security;

-- Il titolare (e l'admin) vede gli inviti dell'officina. Nessuna policy di scrittura: inviti creati,
-- annullati e accettati solo dalle funzioni qui sotto.
create policy "inviti_operatore: lettura titolare o admin"
  on public.inviti_operatore for select to authenticated
  using (public.is_titolare_officina(officina_id) or public.is_admin());

-- Come tutte le tabelle con policy (20261114200100_due_fattori.sql): chi ha la 2FA serve aal2.
create policy "2fa: sessione al secondo livello"
  on public.inviti_operatore as restrictive for all to authenticated
  using ((select public.mfa_soddisfatta()))
  with check ((select public.mfa_soddisfatta()));

-- Solo lettura dall'API, anche senza contare sulla RLS.
revoke all on public.inviti_operatore from anon;
revoke insert, update, delete, truncate, references, trigger on public.inviti_operatore from authenticated;

-- ---------------------------------------------------------------------------------------------------
-- Il ruolo CLIENTE ↔ OFFICINA con la chiave `tyrecare.cambia_ruolo`
-- ---------------------------------------------------------------------------------------------------
-- Uguale alla versione di 20261024120000_officine_campi_riservati.sql, più il caso della chiave. I trigger
-- (profiles_proteggi_campi, officine_proteggi_campi) restano quelli di allora; create or replace mantiene i
-- permessi revocati in 20261114200000_sicurezza_permessi.sql §3.

create or replace function public.proteggi_campi_riservati()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_admin() then
    return new;
  end if;

  -- IF annidati: PL/pgSQL non interrompe la valutazione di `and`, e new.ruolo su `officine`
  -- (o new.stato_affiliazione su `profiles`) darebbe errore.
  if tg_table_name = 'profiles' then
    if new.ruolo is distinct from old.ruolo then
      -- T540: una funzione autorizzata (accetta_invito_operatore) apre la chiave solo per il suo update.
      if coalesce(current_setting('tyrecare.cambia_ruolo', true), '') <> 'si'
        or old.ruolo not in ('CLIENTE', 'OFFICINA')
        or new.ruolo not in ('CLIENTE', 'OFFICINA') then
        raise exception 'Solo un amministratore può cambiare il ruolo di un utente'
          using errcode = '42501';
      end if;
    end if;
  elsif tg_table_name = 'officine' then
    if new.stato_affiliazione is distinct from old.stato_affiliazione then
      raise exception 'Solo un amministratore può cambiare lo stato di affiliazione'
        using errcode = '42501';
    end if;
    if new.ragione_sociale is distinct from old.ragione_sociale then
      raise exception 'Solo un amministratore può cambiare la ragione sociale'
        using errcode = '42501';
    end if;
    if new.partita_iva is distinct from old.partita_iva then
      raise exception 'Solo un amministratore può cambiare la partita IVA'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Funzioni
-- ---------------------------------------------------------------------------------------------------

-- Crea un invito per un dipendente e restituisce il codice in chiaro (una volta sola). Solo il titolare
-- di un'officina ATTIVA.
create function public.crea_invito_operatore(p_officina_id uuid, p_email text)
returns table (codice text, scade_il timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_codice text := encode(extensions.gen_random_bytes(16), 'hex');
  v_scade_il timestamptz := now() + interval '14 days';
begin
  if not public.is_titolare_officina(p_officina_id) then
    raise exception 'Accesso riservato al titolare' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.officine o where o.id = p_officina_id and o.stato_affiliazione = 'ATTIVA'
  ) then
    raise exception 'OFFICINA_NON_ATTIVA';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'EMAIL_NON_VALIDA';
  end if;
  if exists (
    select 1
    from public.officina_utenti m
    join auth.users u on u.id = m.profile_id
    where m.officina_id = p_officina_id and lower(u.email) = v_email
  ) then
    raise exception 'GIA_NEL_PERSONALE';
  end if;

  -- Vale solo l'ultimo invito: quelli ancora aperti della stessa officina per la stessa email si annullano
  update public.inviti_operatore i
  set annullato_il = now()
  where i.officina_id = p_officina_id and i.email = v_email
    and i.usato_il is null and i.annullato_il is null;

  insert into public.inviti_operatore (officina_id, email, codice_hash, creato_da, scade_il)
  values (p_officina_id, v_email, public.impronta_codice(v_codice), (select auth.uid()), v_scade_il);

  return query select v_codice, v_scade_il;
end;
$$;

-- Annulla un invito ancora aperto. Solo il titolare dell'officina dell'invito; un id inesistente è 42501
-- come un invito di un'altra officina (non si scopre quali id esistono). Ripetibile.
create function public.annulla_invito_operatore(p_invito_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_officina_id uuid;
begin
  select i.officina_id into v_officina_id from public.inviti_operatore i where i.id = p_invito_id;
  if v_officina_id is null or not public.is_titolare_officina(v_officina_id) then
    raise exception 'Invito non trovato' using errcode = '42501';
  end if;
  update public.inviti_operatore i
  set annullato_il = now()
  where i.id = p_invito_id and i.usato_il is null and i.annullato_il is null;
end;
$$;

-- Cosa dice un invito, per la pagina che il dipendente apre dal link (anche prima di accedere). Chi ha
-- il codice è il destinatario: può sapere officina, email dell'invito e stato. Nessuna riga se il codice
-- non esiste. Stato: VALIDO, USATO, ANNULLATO, SCADUTO.
create function public.info_invito_operatore(p_codice text)
returns table (
  officina text,
  email text,
  scade_il timestamptz,
  stato text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    o.ragione_sociale,
    i.email,
    i.scade_il,
    case
      when i.usato_il is not null then 'USATO'
      when i.annullato_il is not null then 'ANNULLATO'
      when i.scade_il < now() then 'SCADUTO'
      else 'VALIDO'
    end
  from public.inviti_operatore i
  join public.officine o on o.id = i.officina_id
  where i.codice_hash = public.impronta_codice(p_codice);
$$;

-- Il dipendente accetta: diventa OPERATORE dell'officina e, se era CLIENTE, OFFICINA. Restituisce la
-- ragione sociale dell'officina.
create function public.accetta_invito_operatore(p_codice text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invito public.inviti_operatore;
  v_email text;
  v_officina text;
  v_stato public.stato_affiliazione;
begin
  if v_uid is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  select * into v_invito
  from public.inviti_operatore i
  where i.codice_hash = public.impronta_codice(p_codice)
  for update;
  if not found then
    raise exception 'INVITO_NON_VALIDO';
  end if;

  if v_invito.usato_il is not null then
    raise exception 'INVITO_GIA_USATO';
  end if;
  if v_invito.annullato_il is not null then
    raise exception 'INVITO_ANNULLATO';
  end if;
  if v_invito.scade_il < now() then
    raise exception 'INVITO_SCADUTO';
  end if;

  -- Solo l'account con la stessa email, confermata
  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is distinct from v_invito.email then
    raise exception 'EMAIL_DIVERSA';
  end if;

  select o.ragione_sociale, o.stato_affiliazione into v_officina, v_stato
  from public.officine o
  where o.id = v_invito.officina_id;
  if v_stato is distinct from 'ATTIVA' then
    raise exception 'OFFICINA_NON_ATTIVA';
  end if;

  -- Stesso lock di richiedi_affiliazione: una richiesta di affiliazione e un'accettazione contemporanee
  -- dello stesso account si mettono in fila, e la seconda trova la riga in officina_utenti.
  perform pg_advisory_xact_lock(hashtextextended('richiedi_affiliazione:' || v_uid::text, 0));

  if exists (select 1 from public.officina_utenti where profile_id = v_uid) then
    raise exception 'GIA_IN_OFFICINA';
  end if;

  insert into public.officina_utenti (officina_id, profile_id, ruolo)
  values (v_invito.officina_id, v_uid, 'OPERATORE');

  update public.inviti_operatore set usato_il = now(), usato_da = v_uid where id = v_invito.id;

  -- Un CLIENTE diventa OFFICINA; ADMIN (o chi è già OFFICINA) resta com'è. La chiave vale solo per
  -- questo update: un update diretto più avanti nella stessa transazione resta vietato.
  perform set_config('tyrecare.cambia_ruolo', 'si', true);
  update public.profiles set ruolo = 'OFFICINA' where id = v_uid and ruolo = 'CLIENTE';
  perform set_config('tyrecare.cambia_ruolo', '', true);

  return v_officina;
end;
$$;

comment on function public.crea_invito_operatore(uuid, text) is
  'Il titolare di un''officina ATTIVA invita un dipendente: restituisce il codice in chiaro (una volta sola).';
comment on function public.annulla_invito_operatore(uuid) is
  'Il titolare annulla un invito per operatore ancora aperto. Ripetibile.';
comment on function public.info_invito_operatore(text) is
  'Officina, email, scadenza e stato di un invito per operatore, dal codice del link (anche senza accesso).';
comment on function public.accetta_invito_operatore(text) is
  'L''account con l''email dell''invito (confermata) diventa OPERATORE dell''officina; CLIENTE diventa OFFICINA.';

revoke execute on function public.crea_invito_operatore(uuid, text) from public, anon;
revoke execute on function public.annulla_invito_operatore(uuid) from public, anon;
revoke execute on function public.info_invito_operatore(text) from public;
revoke execute on function public.accetta_invito_operatore(text) from public, anon;
grant execute on function public.crea_invito_operatore(uuid, text) to authenticated;
grant execute on function public.annulla_invito_operatore(uuid) to authenticated;
grant execute on function public.info_invito_operatore(text) to anon, authenticated;
grant execute on function public.accetta_invito_operatore(text) to authenticated;
