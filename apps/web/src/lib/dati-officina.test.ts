import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  caricaDatiOfficina,
  officinaOffreStrada,
  salvaDatiOfficina,
  statoCasella,
  testoPosizione,
} from './dati-officina';
import { ErroreModulo } from './errori';

import { azzeraFinto, chiamate, finto, from } from '../test/supabase-finto';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

beforeEach(() => azzeraFinto());
afterEach(() => vi.useRealTimers());

const COLONNE =
  'ragione_sociale, partita_iva, indirizzo, cap, citta, provincia, telefono, email, latitudine, longitudine, intervento_strada, raggio_strada_km';

const DATI = {
  indirizzo: 'Via Roma 1',
  cap: '10100',
  citta: 'Torino',
  provincia: 'TO',
  telefono: '+39 011 1234567',
  email: 'info@esempio.it',
  latitudine: 45.070312,
  longitudine: 7.686856,
  intervento_strada: true,
  raggio_strada_km: 25,
};

describe('caricaDatiOfficina', () => {
  it("legge le colonne dell'officina con eq id e single", async () => {
    const riga = { ragione_sociale: 'Gomme Rossi', ...DATI, partita_iva: '12345678901' };
    finto.risultato = { data: riga, error: null };
    await expect(caricaDatiOfficina('o1')).resolves.toBe(riga);
    expect(from).toHaveBeenCalledWith('officine');
    expect(chiamate).toEqual([['select', COLONNE], ['eq', 'id', 'o1'], ['single']]);
  });

  it('un errore di lettura viene rilanciato', async () => {
    const errore = { code: '42501', message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaDatiOfficina('o1')).rejects.toBe(errore);
  });
});

describe('salvaDatiOfficina', () => {
  it('aggiorna con i dati esatti, eq id, select id e single', async () => {
    finto.risultato = { data: { id: 'o1' }, error: null };
    await expect(salvaDatiOfficina('o1', DATI)).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledWith('officine');
    expect(chiamate).toEqual([['update', DATI], ['eq', 'id', 'o1'], ['select', 'id'], ['single']]);
  });

  it('PGRST116 (0 righe, non è il titolare) diventa un ErroreModulo con il codice', async () => {
    finto.risultato = {
      data: null,
      error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
      status: 406,
    };
    const errore = await salvaDatiOfficina('o1', DATI).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(
      "Non è stato possibile salvare: solo il titolare può modificare i dati dell'officina. Ricarica la pagina e riprova.",
    );
    expect((errore as ErroreModulo).codice).toBe('PGRST116');
    expect(from).toHaveBeenCalledTimes(1);
  });

  it('POSIZIONE_CAMBIATA_DA_POCO diventa un ErroreModulo sotto la posizione', async () => {
    finto.risultato = {
      data: null,
      error: { code: 'P0001', message: 'POSIZIONE_CAMBIATA_DA_POCO' },
      status: 400,
    };
    const errore = await salvaDatiOfficina('o1', DATI).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(
      'La posizione è già stata cambiata nelle ultime 24 ore: potrai cambiarla di nuovo domani.',
    );
    expect((errore as ErroreModulo).campo).toBe('posizione');
  });

  it('un altro errore passa invariato', async () => {
    const errore = { code: '23514', message: 'x' };
    finto.risultato = { data: null, error: errore, status: 400 };
    await expect(salvaDatiOfficina('o1', DATI)).rejects.toBe(errore);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it('dopo un errore di rete riprova una volta e riesce', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const reteCaduta = { data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 };
    from.mockImplementationOnce(() => ({
      update: () => ({
        eq: () => ({ select: () => ({ single: () => Promise.resolve(reteCaduta) }) }),
      }),
    }));
    finto.risultato = { data: { id: 'o1' }, error: null };
    const risultato = salvaDatiOfficina('o1', DATI);
    await vi.advanceTimersByTimeAsync(400);
    await expect(risultato).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledTimes(2);
  });
});

describe('officinaOffreStrada', () => {
  it('vero se la colonna è vera, e interroga solo intervento_strada', async () => {
    finto.risultato = { data: { intervento_strada: true }, error: null };
    await expect(officinaOffreStrada('o1')).resolves.toBe(true);
    expect(from).toHaveBeenCalledWith('officine');
    expect(chiamate).toEqual([['select', 'intervento_strada'], ['eq', 'id', 'o1'], ['single']]);
  });

  it('falso se la colonna è falsa', async () => {
    finto.risultato = { data: { intervento_strada: false }, error: null };
    await expect(officinaOffreStrada('o1')).resolves.toBe(false);
  });

  it('un errore di lettura dà falso senza lanciare', async () => {
    finto.risultato = { data: null, error: { message: 'x' } };
    await expect(officinaOffreStrada('o1')).resolves.toBe(false);
  });
});

describe('testoPosizione', () => {
  it('con entrambe le coordinate', () => {
    expect(testoPosizione({ latitudine: 45.070312, longitudine: 7.686856 })).toBe(
      '45.070312, 7.686856',
    );
  });

  it('latitudine mancante: vuota', () => {
    expect(testoPosizione({ latitudine: null, longitudine: 7.686856 })).toBe('');
  });

  it('longitudine mancante: vuota', () => {
    expect(testoPosizione({ latitudine: 45.070312, longitudine: null })).toBe('');
  });

  it('entrambe mancanti: vuota', () => {
    expect(testoPosizione({ latitudine: null, longitudine: null })).toBe('');
  });

  it('zero è una coordinata valida', () => {
    expect(testoPosizione({ latitudine: 0, longitudine: 0 })).toBe('0, 0');
  });
});

describe('statoCasella', () => {
  it('posizione illeggibile: disattivata e non spuntata, anche se era scelta', () => {
    expect(statoCasella(false, true)).toEqual({ disabled: true, checked: false });
    expect(statoCasella(false, false)).toEqual({ disabled: true, checked: false });
  });

  it("posizione leggibile: attiva con l'ultima scelta dell'utente", () => {
    expect(statoCasella(true, true)).toEqual({ disabled: false, checked: true });
    expect(statoCasella(true, false)).toEqual({ disabled: false, checked: false });
  });
});
