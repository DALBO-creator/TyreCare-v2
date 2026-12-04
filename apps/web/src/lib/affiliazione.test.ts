import { beforeEach, describe, expect, it, vi } from 'vitest';
import { richiediAffiliazione } from './affiliazione';
import { ErroreModulo } from './errori';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ getSupabase: () => ({ rpc }) }));

const DATI = {
  ragione_sociale: 'Gomme Verdi',
  partita_iva: '12345678903',
  citta: 'Torino',
  telefono: '',
};

/** Errore come lo manda PostgREST. */
const errorePostgrest = (message: string, code?: string) => ({
  message,
  code,
  details: null,
  hint: null,
});

async function esito(dati = DATI): Promise<unknown> {
  try {
    await richiediAffiliazione(dati);
  } catch (e) {
    return e;
  }
  throw new Error('doveva fallire');
}

beforeEach(() => rpc.mockReset());

describe('richiediAffiliazione', () => {
  it('con telefono lo passa a richiedi_affiliazione e restituisce l’id', async () => {
    rpc.mockResolvedValue({ data: 'off-1', error: null });
    await expect(richiediAffiliazione({ ...DATI, telefono: '011 123456' })).resolves.toBe('off-1');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('richiedi_affiliazione', {
      p_ragione_sociale: 'Gomme Verdi',
      p_partita_iva: '12345678903',
      p_citta: 'Torino',
      p_telefono: '011 123456',
    });
  });

  it('con telefono vuoto non passa p_telefono', async () => {
    rpc.mockResolvedValue({ data: 'off-2', error: null });
    await richiediAffiliazione(DATI);
    expect(rpc).toHaveBeenCalledWith('richiedi_affiliazione', {
      p_ragione_sociale: 'Gomme Verdi',
      p_partita_iva: '12345678903',
      p_citta: 'Torino',
    });
    expect(Object.keys(rpc.mock.calls[0]![1])).toEqual([
      'p_ragione_sociale',
      'p_partita_iva',
      'p_citta',
    ]);
  });

  it.each([
    ['GIA_IN_OFFICINA', "Il tuo account lavora già in un'officina.", undefined],
    ['PARTITA_IVA_NON_VALIDA', 'Partita IVA non valida', 'partita_iva'],
    [
      'RAGIONE_SOCIALE_NON_VALIDA',
      'La ragione sociale deve avere da 2 a 200 caratteri.',
      'ragione_sociale',
    ],
    ['CITTA_MANCANTE', 'Inserisci la città', 'citta'],
    [
      'PARTITA_IVA_GIA_PRESENTE',
      'Questa partita IVA è già registrata: scrivici con «Invia un commento».',
      'partita_iva',
    ],
  ])('traduce %s (P0001) in un ErroreModulo', async (chiave, testo, campo) => {
    rpc.mockResolvedValue({ data: null, error: errorePostgrest(chiave, 'P0001') });
    const e = await esito();
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as ErroreModulo).message).toBe(testo);
    expect((e as ErroreModulo).campo).toBe(campo);
    expect((e as ErroreModulo).codice).toBe(chiave);
  });

  it.each([
    ['chiave nota con codice diverso da P0001', errorePostgrest('PARTITA_IVA_NON_VALIDA', '23505')],
    ['chiave ereditata (constructor)', errorePostgrest('constructor', 'P0001')],
    ['chiave ereditata (toString)', errorePostgrest('toString', 'P0001')],
    ['errore senza code', { message: 'CITTA_MANCANTE' }],
    ['chiave sconosciuta', errorePostgrest('ALTRO', 'P0001')],
  ])('%s: passa invariato', async (_nome, errore) => {
    rpc.mockResolvedValue({ data: null, error: errore });
    expect(await esito()).toBe(errore);
  });
});
