import type { DatiOfficina, Tables } from '@tyrecare/shared';
import { codiceErrore, ErroreModulo } from './errori';
import { conRiprova } from './rete';
import { getSupabase } from './supabase';

// Indirizzo, contatti e posizione dell'officina (Fase 4). Li scrive il TITOLARE (policy RLS
// "officine: modifica titolare o admin"); ragione sociale e partita IVA le cambia solo l'amministratore.

export type DatiOfficinaSalvati = Pick<
  Tables<'officine'>,
  | 'ragione_sociale'
  | 'partita_iva'
  | 'indirizzo'
  | 'cap'
  | 'citta'
  | 'provincia'
  | 'telefono'
  | 'email'
  | 'latitudine'
  | 'longitudine'
  | 'intervento_strada'
  | 'raggio_strada_km'
>;

export async function caricaDatiOfficina(officinaId: string): Promise<DatiOfficinaSalvati> {
  const { data, error } = await getSupabase()
    .from('officine')
    .select(
      'ragione_sociale, partita_iva, indirizzo, cap, citta, provincia, telefono, email, latitudine, longitudine, intervento_strada, raggio_strada_km',
    )
    .eq('id', officinaId)
    .single();
  if (error) throw error;
  return data;
}

export async function salvaDatiOfficina(
  officinaId: string,
  dati: DatiOfficina & Pick<DatiOfficinaSalvati, 'intervento_strada' | 'raggio_strada_km'>,
): Promise<void> {
  const { error } = await conRiprova(() =>
    getSupabase().from('officine').update(dati).eq('id', officinaId).select('id').single(),
  );
  if (!error) return;
  // Un'officina attiva sposta la posizione al massimo una volta ogni 24 ore (triangolazione, 2026-12-18)
  if (error.message === 'POSIZIONE_CAMBIATA_DA_POCO') {
    throw new ErroreModulo(
      'La posizione è già stata cambiata nelle ultime 24 ore: potrai cambiarla di nuovo domani.',
      'posizione',
    );
  }
  // 0 righe: officina assente o modifica non permessa dalla RLS (non è il titolare): mai un successo silenzioso
  if (codiceErrore(error) === 'PGRST116') {
    throw new ErroreModulo(
      "Non è stato possibile salvare: solo il titolare può modificare i dati dell'officina. Ricarica la pagina e riprova.",
      undefined,
      'PGRST116',
    );
  }
  throw error;
}

/** Vero se l'officina offre l'aiuto su strada (per il link nella home); errore di lettura = no. */
export async function officinaOffreStrada(officinaId: string): Promise<boolean> {
  const { data, error } = await getSupabase()
    .from('officine')
    .select('intervento_strada')
    .eq('id', officinaId)
    .single();
  return !error && data.intervento_strada;
}

/** Posizione come la mostra il campo: "45.070312, 7.686856", vuota se manca. */
export const testoPosizione = (
  d: Pick<DatiOfficinaSalvati, 'latitudine' | 'longitudine'>,
): string =>
  d.latitudine === null || d.longitudine === null ? '' : `${d.latitudine}, ${d.longitudine}`;

/**
 * Stato della casella "Offro l'aiuto su strada": senza posizione leggibile è disattivata e non spuntata;
 * con la posizione leggibile è attiva e riprende l'ultima scelta dell'utente.
 */
export const statoCasella = (
  posizioneLeggibile: boolean,
  sceltaUtente: boolean,
): { disabled: boolean; checked: boolean } =>
  posizioneLeggibile
    ? { disabled: false, checked: sceltaUtente }
    : { disabled: true, checked: false };
