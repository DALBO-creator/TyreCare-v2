-- Test della proposta scaduta (migrazione "proposta_scaduta", R52): una PROPOSTA il cui orario è
-- passato non si può più accettare, solo rifiutare. Richiede i dati di seed.sql (Gomme Rossi, Giulia
-- cliente, Paolo titolare2). Eseguire con: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

-- Simula una richiesta dal client con il JWT dell'utente indicato.
create function pg_temp.come(p_utente uuid) returns void language plpgsql as $$
begin
  reset role;
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_utente, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
end;
$$;

-- Tre prenotazioni di Giulia a Gomme Rossi, inserite come postgres. now() è fisso per tutta la
-- transazione, quindi gli orari calcolati qui sotto restano uguali nelle attese.
--   A: PROPOSTA con orario passato da 2 ore
--   B: PROPOSTA con orario fra 2 giorni
--   C: CONFERMATA con orario passato da 2 ore (accettata prima che scadesse)
insert into public.prenotazioni (
  id, officina_id, servizio, cliente_id, nome_cliente, telefono_cliente, targa, giorno, fascia,
  stato, appuntamento
)
values
  ('a9449000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-000000000001', 'Cambio gomme',
   'a0000000-0000-4000-8000-000000000004', 'Giulia Verdi', '+39 347 1112223', 'AB123CD',
   ((now() - interval '2 hours') at time zone 'Europe/Rome')::date, 'MATTINA', 'PROPOSTA',
   now() - interval '2 hours'),
  ('a9449000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000001', 'Cambio gomme',
   'a0000000-0000-4000-8000-000000000004', 'Giulia Verdi', '+39 347 1112223', 'AB123CD',
   (now() at time zone 'Europe/Rome')::date, 'MATTINA', 'PROPOSTA',
   now() + interval '2 days'),
  ('a9449000-0000-4000-8000-00000000000c', 'b0000000-0000-4000-8000-000000000001', 'Cambio gomme',
   'a0000000-0000-4000-8000-000000000004', 'Giulia Verdi', '+39 347 1112223', 'AB123CD',
   ((now() - interval '2 hours') at time zone 'Europe/Rome')::date, 'MATTINA', 'CONFERMATA',
   now() - interval '2 hours');

-- ---------------------------------------------------------------- un altro utente
select pg_temp.come('a0000000-0000-4000-8000-000000000005');
select throws_ok(
  $$select public.rispondi_proposta('a9449000-0000-4000-8000-00000000000a', false)$$,
  '42501', 'Prenotazione non trovata',
  'un altro utente: non risponde alla proposta di Giulia'
);

-- ---------------------------------------------------------------- proposta scaduta
select pg_temp.come('a0000000-0000-4000-8000-000000000004');
select throws_ok(
  $$select public.rispondi_proposta('a9449000-0000-4000-8000-00000000000a', true)$$,
  'P0001', 'PROPOSTA_SCADUTA',
  'cliente: non accetta una proposta il cui orario è passato'
);
reset role;
select is(
  (select stato::text from public.prenotazioni where id = 'a9449000-0000-4000-8000-00000000000a'),
  'PROPOSTA',
  'proposta scaduta: resta PROPOSTA (né l''altro utente né l''accettazione l''hanno cambiata)'
);

select pg_temp.come('a0000000-0000-4000-8000-000000000004');
select lives_ok(
  $$select public.rispondi_proposta('a9449000-0000-4000-8000-00000000000a', false)$$,
  'cliente: rifiuta una proposta scaduta'
);
reset role;
select is(
  (select stato::text from public.prenotazioni where id = 'a9449000-0000-4000-8000-00000000000a'),
  'ANNULLATA',
  'proposta scaduta rifiutata: ANNULLATA'
);

-- ---------------------------------------------------------------- proposta futura
select pg_temp.come('a0000000-0000-4000-8000-000000000004');
select lives_ok(
  $$select public.rispondi_proposta('a9449000-0000-4000-8000-00000000000b', true)$$,
  'cliente: accetta una proposta fra 2 giorni'
);
reset role;
select is(
  (select stato::text from public.prenotazioni where id = 'a9449000-0000-4000-8000-00000000000b'),
  'CONFERMATA',
  'proposta futura accettata: CONFERMATA'
);
select is(
  (select giorno from public.prenotazioni where id = 'a9449000-0000-4000-8000-00000000000b'),
  ((now() + interval '2 days') at time zone 'Europe/Rome')::date,
  'proposta futura accettata: giorno = data italiana dell''orario proposto'
);

-- ---------------------------------------------------------------- già confermata, orario passato
select pg_temp.come('a0000000-0000-4000-8000-000000000004');
select lives_ok(
  $$select public.rispondi_proposta('a9449000-0000-4000-8000-00000000000c', true)$$,
  'cliente: riprovare ad accettare un appuntamento già confermato e passato non è un errore'
);
reset role;
select is(
  (select stato::text from public.prenotazioni where id = 'a9449000-0000-4000-8000-00000000000c'),
  'CONFERMATA',
  'già confermata: stato invariato (ritorno anticipato prima del controllo di scadenza)'
);

select * from finish();
rollback;
