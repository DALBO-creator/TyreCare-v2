-- T450 (idea T276, R53): l'amministratore che sospende un'officina può scrivere un motivo, che arriva ai
-- titolari nell'avviso «La tua officina è sospesa».
--
-- - sospendi_officina(uuid, text): funzione nuova, **senza default** sul motivo, così la chiamata con un
--   solo argomento resta univoca e va alla firma di sempre. Corpo di 20261108001300 (T290): controllo
--   admin, `select … for update`, OFFICINA_NON_TROVATA, update solo se non già SOSPESA, avviso solo se
--   prima era ATTIVA (R43). Il motivo si ripulisce come in rifiuta_affiliazione (spazi → null) e oltre
--   300 caratteri dà MOTIVO_TROPPO_LUNGO, controllato dopo il controllo admin (un non admin riceve 42501).
--   Senza motivo il testo dell'avviso è identico, carattere per carattere, a quello di oggi.
-- - sospendi_officina(uuid): stessa firma, ora chiama la nuova con motivo nullo: un solo corpo da
--   mantenere. Permessi e commento ripetuti per entrambe le firme.
-- - Il registro admin (admin_registro) scrive già la sospensione dal trigger su `officine`: il motivo non
--   ci va, resta solo nel testo dell'avviso ai titolari.
-- Nessuna tabella e nessun dato esistente cambiano.

create function public.sospendi_officina(p_officina_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_prima public.stato_affiliazione;
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'Accesso riservato' using errcode = '42501';
  end if;

  if char_length(v_motivo) > 300 then
    raise exception 'MOTIVO_TROPPO_LUNGO';
  end if;

  -- Stato di partenza, con il lock della riga fino alla fine della transazione.
  select stato_affiliazione into v_prima
  from public.officine
  where id = p_officina_id
  for update;

  if not found then
    raise exception 'OFFICINA_NON_TROVATA';
  end if;

  -- R14: il ruolo dei titolari non cambia.
  update public.officine set stato_affiliazione = 'SOSPESA'
  where id = p_officina_id and stato_affiliazione is distinct from 'SOSPESA';

  -- R43: avviso solo a chi era visibile ai clienti (da IN_ATTESA o già SOSPESA niente).
  if v_prima = 'ATTIVA' then
    insert into public.notifiche (destinatario_id, tipo, titolo, testo, link)
    select
      m.profile_id,
      'AFFILIAZIONE_SOSPESA',
      'La tua officina è sospesa',
      left(
        case
          when v_motivo is null then
            o.ragione_sociale
              || ' non è più visibile ai clienti. Per sapere perché scrivici con «Invia un commento».'
          else
            o.ragione_sociale
              || ' non è più visibile ai clienti. Per domande scrivici con «Invia un commento». Motivo: '
              || v_motivo
        end,
        600
      ),
      '/commento'
    from public.officina_utenti m
    join public.officine o on o.id = m.officina_id
    where m.officina_id = p_officina_id and m.ruolo = 'TITOLARE';
  end if;
end;
$$;

comment on function public.sospendi_officina(uuid, text) is
  'Mette l''officina SOSPESA (invisibile ai clienti) e, solo se prima era ATTIVA, avvisa i suoi titolari col motivo (facoltativo, max 300 caratteri); il ruolo dei titolari non cambia. Il motivo non va nel registro admin. Solo admin o senza utente.';

revoke execute on function public.sospendi_officina(uuid, text) from public, anon;
grant execute on function public.sospendi_officina(uuid, text) to authenticated;

create or replace function public.sospendi_officina(p_officina_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Il controllo admin è nel corpo a due argomenti: auth.uid() legge i claim della richiesta anche qui.
  perform public.sospendi_officina(p_officina_id, null::text);
end;
$$;

comment on function public.sospendi_officina(uuid) is
  'Mette l''officina SOSPESA (invisibile ai clienti) e, solo se prima era ATTIVA, avvisa i suoi titolari; il ruolo dei titolari non cambia. Senza motivo: chiama sospendi_officina(uuid, text). Solo admin o senza utente.';

revoke execute on function public.sospendi_officina(uuid) from public, anon;
grant execute on function public.sospendi_officina(uuid) to authenticated;
