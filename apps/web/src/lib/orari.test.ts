import type { NuovaChiusura, Orari } from '@tyrecare/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, catena, chiamate, finto, from } from '../test/supabase-finto';
import { ErroreModulo } from './errori';
import {
  caricaChiusure,
  caricaOrariEChiusure,
  creaChiusura,
  eliminaChiusura,
  salvaOrari,
} from './orari';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

const ORARI: Orari = { lun: [['09:00', '18:00']] };
const CHIUSURA: NuovaChiusura = { dal: '2026-12-24', al: '2026-12-26', motivo: 'Natale' };

/** Catena che si risolve con un risultato suo (per dare risultati diversi a due `from` nella stessa funzione). */
function catenaCon(risultato: unknown) {
  const c = catena();
  c.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
    Promise.resolve(risultato).then(ok, ko);
  return c;
}

beforeEach(() => {
  azzeraFinto();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('salvaOrari', () => {
  it("aggiorna orari e capienza dell'officina e legge una sola riga", async () => {
    await salvaOrari('off-1', ORARI, 4);
    expect(from).toHaveBeenCalledWith('officine');
    expect(chiamate).toEqual([
      ['update', { orari: ORARI, capienza_fascia: 4 }],
      ['eq', 'id', 'off-1'],
      ['select', 'id'],
      ['single'],
    ]);
  });

  it('PGRST116 (0 righe per la RLS) diventa un ErroreModulo chiaro', async () => {
    finto.risultato = { data: null, error: { code: 'PGRST116', message: 'x' } };
    const errore = await salvaOrari('off-1', ORARI, null).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    const e = errore as ErroreModulo;
    expect(e.message).toBe(
      'Non è stato possibile salvare: solo il titolare può modificare gli orari. Ricarica la pagina e riprova.',
    );
    expect(e.codice).toBe('PGRST116');
    expect(e.campo).toBeUndefined();
  });

  it("un altro errore viene rilanciato così com'è", async () => {
    const errore = { code: '42501', message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(salvaOrari('off-1', ORARI, null)).rejects.toBe(errore);
  });
});

describe('caricaChiusure', () => {
  it('filtra per officina e per fine dal giorno indicato, in ordine di data', async () => {
    const righe = [{ id: 'c1' }];
    finto.risultato = { data: righe, error: null };
    expect(await caricaChiusure('off-1', '2026-12-05')).toBe(righe);
    expect(from).toHaveBeenCalledWith('chiusure_officina');
    expect(chiamate).toEqual([
      ['select', '*'],
      ['eq', 'officina_id', 'off-1'],
      ['gte', 'al', '2026-12-05'],
      ['order', 'dal'],
    ]);
  });

  it("rilancia l'errore del database", async () => {
    const errore = { code: '42501', message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaChiusure('off-1', '2026-12-05')).rejects.toBe(errore);
  });
});

describe('caricaOrariEChiusure', () => {
  function rispondi(officina: unknown, chiusure: unknown) {
    from.mockImplementation((tabella: string) =>
      catenaCon(tabella === 'officine' ? officina : chiusure),
    );
  }

  it("prende orari e capienza dalla riga dell'officina e le chiusure da oggi", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T10:00:00Z'));
    const chiusure = [{ id: 'c1' }];
    rispondi(
      { data: { orari: ORARI, capienza_fascia: 3 }, error: null },
      { data: chiusure, error: null },
    );
    expect(await caricaOrariEChiusure('off-1')).toEqual({ orari: ORARI, capienza: 3, chiusure });
    expect(chiamate).toContainEqual(['select', 'orari, capienza_fascia']);
    expect(chiamate).toContainEqual(['eq', 'id', 'off-1']);
    expect(chiamate).toContainEqual(['gte', 'al', '2026-12-05']);
  });

  it('senza limite la capienza è null', async () => {
    rispondi(
      { data: { orari: {}, capienza_fascia: null }, error: null },
      { data: [], error: null },
    );
    expect((await caricaOrariEChiusure('off-1')).capienza).toBeNull();
  });

  it("rilancia l'errore dell'officina", async () => {
    const errore = { code: 'PGRST116', message: 'x' };
    rispondi({ data: null, error: errore }, { data: [], error: null });
    await expect(caricaOrariEChiusure('off-1')).rejects.toBe(errore);
  });
});

describe('creaChiusura', () => {
  beforeEach(() => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-4111-8111-111111111111');
  });

  it('inserisce la chiusura con id e officina', async () => {
    await creaChiusura('off-1', CHIUSURA);
    expect(from).toHaveBeenCalledWith('chiusure_officina');
    expect(chiamate).toEqual([
      ['insert', { ...CHIUSURA, id: '11111111-1111-4111-8111-111111111111', officina_id: 'off-1' }],
    ]);
  });

  it('chiave primaria già presente (23505): il primo tentativo era arrivato, nessun errore', async () => {
    finto.risultato = {
      error: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "chiusure_officina_pkey"',
      },
    };
    await expect(creaChiusura('off-1', CHIUSURA)).resolves.toBeUndefined();
  });

  it('un altro errore viene rilanciato', async () => {
    const errore = { code: '42501', message: 'x' };
    finto.risultato = { error: errore };
    await expect(creaChiusura('off-1', CHIUSURA)).rejects.toBe(errore);
  });

  it('23505 di un altro vincolo viene rilanciato', async () => {
    const errore = {
      code: '23505',
      message: 'duplicate key value violates unique constraint "altro_key"',
    };
    finto.risultato = { error: errore };
    await expect(creaChiusura('off-1', CHIUSURA)).rejects.toBe(errore);
  });
});

describe('eliminaChiusura', () => {
  const ID = 'chiusura-1';

  it('con una riga eliminata risolve senza seconda lettura', async () => {
    from.mockReturnValueOnce(catenaCon({ data: [{ id: ID }], error: null }));

    await expect(eliminaChiusura(ID)).resolves.toBeUndefined();

    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('chiusure_officina');
    expect(chiamate).toEqual([['delete'], ['eq', 'id', ID], ['select', 'id']]);
  });

  it('con 0 righe eliminate e riga ancora presente lancia ErroreModulo (solo il titolare)', async () => {
    from
      .mockReturnValueOnce(catenaCon({ data: [], error: null }))
      .mockReturnValueOnce(catenaCon({ data: { id: ID }, error: null }));

    const promessa = eliminaChiusura(ID);

    await expect(promessa).rejects.toBeInstanceOf(ErroreModulo);
    await expect(promessa).rejects.toHaveProperty(
      'message',
      "Solo il titolare dell'officina può modificare le chiusure.",
    );
    expect(from).toHaveBeenCalledTimes(2);
    expect(from).toHaveBeenNthCalledWith(1, 'chiusure_officina');
    expect(from).toHaveBeenNthCalledWith(2, 'chiusure_officina');
  });

  it('con 0 righe eliminate e riga assente risolve (già eliminata)', async () => {
    from
      .mockReturnValueOnce(catenaCon({ data: [], error: null }))
      .mockReturnValueOnce(catenaCon({ data: null, error: null }));

    await expect(eliminaChiusura(ID)).resolves.toBeUndefined();

    expect(from).toHaveBeenCalledTimes(2);
  });
});
