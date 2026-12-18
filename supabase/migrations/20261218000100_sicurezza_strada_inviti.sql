-- Sicurezza (analisi del 2026-12-18): quattro correzioni.
-- 1) Posizione delle richieste su strada: `richieste_strada_vicine` dà la distanza (0,1 km) ma non la
--    posizione. Spostando le coordinate della propria officina e richiedendo l'elenco, il titolare
--    poteva ricavare la posizione del cliente per triangolazione, o vedere le richieste di tutta Italia.
--    Ora, per un'officina ATTIVA, le coordinate si cambiano al massimo una volta ogni 24 ore (una
--    richiesta resta aperta 2 ore: da una sola posizione si sa solo la distanza). L'admin e il database
--    (postgres, service role) non hanno limiti. Il momento dell'ultimo cambio è in
--    `officine.coordinate_cambiate_il`, che scrive solo il trigger.
-- 2) Un'officina non ancora verificata (IN_ATTESA) o sospesa non crea inviti per i clienti né link
--    pubblici dei report (`OFFICINA_NON_ATTIVA`). I link già creati restano come prima (R12).
-- 3) `notifiche.link`: il controllo `^/[^/]` accettava `/\esempio.com`, che il browser apre come
--    `https://esempio.com/`. Ora il link deve iniziare con `/` e una lettera o una cifra.
-- 4) `iscrizioni_push`: il vincolo dei servizi push conosciuti era `not valid` (non controllava le righe
--    già presenti). Le righe che non lo rispettano si cancellano e il vincolo diventa valido.

-- ---------------------------------------------------------------- 1: coordinate dell'officina
alter table public.officine add column coordinate_cambiate_il timestamptz;

comment on column public.officine.coordinate_cambiate_il is
  'Ultimo cambio di latitudine/longitudine da parte del titolare (lo scrive solo il trigger).';

create function public.proteggi_coordinate_officina()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cambiate boolean := new.latitudine is distinct from old.latitudine
    or new.longitudine is distinct from old.longitudine;
begin
  -- Database, migrazioni, service role e funzioni security definer (current_user non è un ruolo
  -- dell'app), e admin: nessun limite, il valore scritto resta com'è
  if (select auth.uid()) is null
    or current_user not in ('authenticated', 'anon')
    or public.is_admin() then
    return new;
  end if;

  if v_cambiate
    and old.stato_affiliazione = 'ATTIVA'
    and old.coordinate_cambiate_il is not null
    and old.coordinate_cambiate_il > now() - interval '24 hours' then
    raise exception 'POSIZIONE_CAMBIATA_DA_POCO';
  end if;

  -- La colonna non si scrive dal client
  new.coordinate_cambiate_il := case when v_cambiate then now() else old.coordinate_cambiate_il end;
  return new;
end;
$$;
revoke execute on function public.proteggi_coordinate_officina() from public, anon, authenticated;

create trigger officine_proteggi_coordinate
  before update on public.officine
  for each row execute function public.proteggi_coordinate_officina();

-- ---------------------------------------------------------------- 2: officine non attive
create or replace function public.crea_invito_cliente(p_cliente_id uuid, p_email text)
returns table (codice text, scade_il timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_officina_id uuid;
  v_profile_id uuid;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_codice text := encode(extensions.gen_random_bytes(16), 'hex');
  v_scade_il timestamptz := now() + interval '14 days';
begin
  select c.officina_id, c.profile_id into v_officina_id, v_profile_id
  from public.clienti_officina c
  where c.id = p_cliente_id;
  if v_officina_id is null or not public.is_membro_officina(v_officina_id) then
    raise exception 'Cliente non trovato' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.officine o where o.id = v_officina_id and o.stato_affiliazione = 'ATTIVA'
  ) then
    raise exception 'OFFICINA_NON_ATTIVA';
  end if;
  if v_profile_id is not null then
    raise exception 'CLIENTE_GIA_COLLEGATO';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'EMAIL_NON_VALIDA';
  end if;

  -- Vale solo l'ultimo invito: quelli ancora aperti per lo stesso cliente si annullano
  update public.inviti_cliente i
  set annullato_il = now()
  where i.cliente_officina_id = p_cliente_id and i.usato_il is null and i.annullato_il is null;

  insert into public.inviti_cliente (
    officina_id, cliente_officina_id, email, codice_hash, creato_da, scade_il
  ) values (
    v_officina_id, p_cliente_id, v_email, public.impronta_codice(v_codice), (select auth.uid()),
    v_scade_il
  );

  return query select v_codice, v_scade_il;
end;
$$;

create or replace function public.crea_link_report(p_controllo_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_officina_id uuid;
  v_codice text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  select c.officina_id into v_officina_id from public.controlli c where c.id = p_controllo_id;
  if v_officina_id is null or not public.is_membro_officina(v_officina_id) then
    raise exception 'Controllo non trovato' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.officine o where o.id = v_officina_id and o.stato_affiliazione = 'ATTIVA'
  ) then
    raise exception 'OFFICINA_NON_ATTIVA';
  end if;

  insert into public.link_report (controllo_id, officina_id, codice_hash, scade_il, creato_da)
  values (
    p_controllo_id, v_officina_id, public.impronta_codice(v_codice), now() + interval '30 days',
    (select auth.uid())
  );

  return v_codice;
end;
$$;

-- ---------------------------------------------------------------- 3: link delle notifiche
alter table public.notifiche drop constraint notifiche_link_check;
alter table public.notifiche add constraint notifiche_link_check check (link ~ '^/[A-Za-z0-9]');

-- ---------------------------------------------------------------- 4: endpoint push
delete from public.iscrizioni_push
where not (
  char_length(endpoint) <= 2000
  and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/[^\s]*$'
);
alter table public.iscrizioni_push validate constraint iscrizioni_push_endpoint_servizio_noto;
