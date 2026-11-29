-- Una proposta il cui orario è passato non si può più accettare (R52, revisione del treno #142).
--
-- Prima di questa migrazione `rispondi_proposta` portava a CONFERMATA anche una PROPOSTA con
-- `appuntamento` già passato: il cliente che apriva tardi la proposta confermava un appuntamento nel
-- passato. Ora accettare un orario passato dà l'errore PROPOSTA_SCADUTA; rifiutare (ANNULLATA) resta
-- sempre possibile. Il ritorno anticipato per lo stato già raggiunto resta prima del nuovo controllo:
-- riprovare dopo un'accettazione riuscita non è un errore, anche se nel frattempo l'orario è passato.
-- Firma invariata: `database.types.ts` non cambia.

-- Il cliente risponde all'orario proposto dall'officina: accetta (CONFERMATA, con giorno e fascia
-- dell'orario proposto) o rifiuta (ANNULLATA). Ripetibile. Accettare un orario già passato è rifiutato
-- con PROPOSTA_SCADUTA (R52); rifiutare resta sempre possibile.
create or replace function public.rispondi_proposta(p_id uuid, p_accetta boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pren public.prenotazioni;
  v_locale timestamp;
begin
  select * into v_pren from public.prenotazioni where id = p_id for update;
  if not found or v_pren.cliente_id is distinct from (select auth.uid()) then
    raise exception 'Prenotazione non trovata' using errcode = '42501';
  end if;
  if v_pren.stato = (case when p_accetta then 'CONFERMATA' else 'ANNULLATA' end)::public.stato_prenotazione then
    return;
  end if;
  if v_pren.stato <> 'PROPOSTA' then
    raise exception 'STATO_NON_VALIDO';
  end if;
  if p_accetta and v_pren.appuntamento <= now() then
    raise exception 'PROPOSTA_SCADUTA';
  end if;

  if p_accetta then
    v_locale := v_pren.appuntamento at time zone 'Europe/Rome';
    update public.prenotazioni
    set stato = 'CONFERMATA',
        giorno = v_locale::date,
        fascia = (case when v_locale::time < '13:00' then 'MATTINA' else 'POMERIGGIO' end)::public.fascia_oraria
    where id = p_id;
  else
    update public.prenotazioni set stato = 'ANNULLATA' where id = p_id;
  end if;
end;
$$;

revoke execute on function public.rispondi_proposta(uuid, boolean) from public, anon;
grant execute on function public.rispondi_proposta(uuid, boolean) to authenticated;
