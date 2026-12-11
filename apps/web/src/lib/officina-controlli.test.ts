import type { NuovoControllo } from '@tyrecare/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, chiamate, finto, from, rpc } from '../test/supabase-finto';
import { ErroreModulo } from './errori';
import {
  caricaControllo,
  modificaControllo,
  modificaPneumatici,
  registraControllo,
  smontaPneumatici,
} from './officina';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MSG_SALVA = 'Non è stato possibile salvare: ricarica la pagina e riprova.';

const MISURA: NuovoControllo['misure'][number] = {
  posizione: 'ANT_SX',
  battistrada_mm: 6.5,
  pressione_bar: 2.2,
  usura: null,
  danni: '',
};
const CONTROLLO: NuovoControllo = {
  eseguito_il: '2026-12-01',
  km: 45000,
  note: 'Tutto a posto',
  misure: [MISURA],
};
const SENZA_KM: NuovoControllo = { ...CONTROLLO, km: null };

const argomentiRpc = () => rpc.mock.calls[0]?.[1] as Record<string, unknown>;

beforeEach(() => {
  azzeraFinto();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('registraControllo', () => {
  it('chiama la rpc registra_controllo con tutti gli argomenti, km compreso', async () => {
    await registraControllo('v-1', CONTROLLO);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]?.[0]).toBe('registra_controllo');
    const arg = argomentiRpc();
    expect(arg.p_id).toMatch(UUID);
    expect(arg).toEqual({
      p_id: arg.p_id,
      p_veicolo_id: 'v-1',
      p_eseguito_il: '2026-12-01',
      p_km: 45000,
      p_note: 'Tutto a posto',
      p_misure: [MISURA],
    });
  });

  it('senza km non passa p_km', async () => {
    await registraControllo('v-1', SENZA_KM);
    expect(argomentiRpc()).not.toHaveProperty('p_km');
  });

  it('p_misure sono copie semplici delle misure', async () => {
    await registraControllo('v-1', CONTROLLO);
    const misure = argomentiRpc().p_misure as unknown[];
    expect(misure[0]).toEqual(MISURA);
    expect(misure[0]).not.toBe(MISURA);
  });

  it('un errore viene lanciato invariato, senza riprovare', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    rpc.mockResolvedValueOnce({ data: null, error: errore, status: 403 });
    await expect(registraControllo('v-1', CONTROLLO)).rejects.toBe(errore);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('un errore non di rete (status 400) non riprova', async () => {
    const errore = { code: 'P0001', message: 'KO' };
    rpc.mockResolvedValueOnce({ data: null, error: errore, status: 400 });
    await expect(registraControllo('v-1', CONTROLLO)).rejects.toBe(errore);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('dopo un errore di rete riprova una volta con lo stesso p_id', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' }, status: 0 });
    const invio = registraControllo('v-1', CONTROLLO);
    await vi.advanceTimersByTimeAsync(400);
    await expect(invio).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(2);
    const [primo, secondo] = rpc.mock.calls.map((c) => c[1] as { p_id: string });
    expect(primo?.p_id).toMatch(UUID);
    expect(secondo?.p_id).toBe(primo?.p_id);
  });
});

describe('modificaControllo', () => {
  it('chiama la rpc modifica_controllo con l’id passato e km presente', async () => {
    await modificaControllo('c-1', CONTROLLO);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]?.[0]).toBe('modifica_controllo');
    expect(argomentiRpc()).toEqual({
      p_id: 'c-1',
      p_eseguito_il: '2026-12-01',
      p_km: 45000,
      p_note: 'Tutto a posto',
      p_misure: [MISURA],
    });
  });

  it('senza km non passa p_km', async () => {
    await modificaControllo('c-1', SENZA_KM);
    expect(argomentiRpc()).not.toHaveProperty('p_km');
  });

  it('p_misure sono copie semplici delle misure', async () => {
    await modificaControllo('c-1', CONTROLLO);
    const misure = argomentiRpc().p_misure as unknown[];
    expect(misure[0]).toEqual(MISURA);
    expect(misure[0]).not.toBe(MISURA);
  });

  it('un errore viene lanciato invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    rpc.mockResolvedValueOnce({ data: null, error: errore, status: 403 });
    await expect(modificaControllo('c-1', CONTROLLO)).rejects.toBe(errore);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('dopo un errore di rete riprova una volta con lo stesso p_id', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' }, status: 0 });
    const invio = modificaControllo('c-1', CONTROLLO);
    await vi.advanceTimersByTimeAsync(400);
    await expect(invio).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.map((c) => (c[1] as { p_id: string }).p_id)).toEqual(['c-1', 'c-1']);
  });
});

describe('modificaPneumatici', () => {
  const IDS = ['p-1', 'p-2'];
  const DATI = {
    stagione: 'ESTIVO',
    misura: '205/55 R16',
    marca: 'Pirelli',
    modello: 'Cinturato',
    dot: '1224',
    montato_il: '2026-11-01',
  } as unknown as Parameters<typeof modificaPneumatici>[1];

  it('aggiorna i pneumatici scelti e risolve se tornano tutte le righe', async () => {
    finto.risultato = { data: [{ id: 'p-1' }, { id: 'p-2' }], error: null };
    await expect(modificaPneumatici(IDS, DATI)).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledWith('pneumatici');
    expect(chiamate).toEqual([
      ['update', DATI],
      ['in', 'id', IDS],
      ['select', 'id'],
    ]);
  });

  it('23514 diventa ErroreModulo con testo e campo esatti', async () => {
    finto.risultato = { data: null, error: { code: '23514', message: 'check violation' } };
    const e = await modificaPneumatici(IDS, DATI).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    const errore = e as ErroreModulo;
    expect(errore.message).toBe('La data di montaggio è successiva allo smontaggio');
    expect(errore.campo).toBe('montato_il');
    expect(errore.codice).toBeUndefined();
  });

  it('un altro errore viene lanciato invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { data: null, error: errore };
    await expect(modificaPneumatici(IDS, DATI)).rejects.toBe(errore);
  });

  it('con meno righe di ids lancia l’errore di salvataggio', async () => {
    finto.risultato = { data: [{ id: 'p-1' }], error: null };
    const e = await modificaPneumatici(IDS, DATI).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as ErroreModulo).message).toBe(MSG_SALVA);
    expect((e as ErroreModulo).campo).toBeUndefined();
  });
});

describe('smontaPneumatici', () => {
  const IDS = ['p-1', 'p-2'];

  it('imposta smontato_il sui pneumatici scelti e risolve se tornano tutte le righe', async () => {
    finto.risultato = { data: [{ id: 'p-1' }, { id: 'p-2' }], error: null };
    await expect(smontaPneumatici(IDS, '2026-12-05')).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledWith('pneumatici');
    expect(chiamate).toEqual([
      ['update', { smontato_il: '2026-12-05' }],
      ['in', 'id', IDS],
      ['select', 'id'],
    ]);
  });

  it('23514 diventa ErroreModulo con testo e campo esatti', async () => {
    finto.risultato = { data: null, error: { code: '23514', message: 'check violation' } };
    const e = await smontaPneumatici(IDS, '2026-12-05').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    const errore = e as ErroreModulo;
    expect(errore.message).toBe(
      'La data è precedente al montaggio di questi pneumatici: controllala',
    );
    expect(errore.campo).toBe('smontato_il');
    expect(errore.codice).toBeUndefined();
  });

  it('un altro errore viene lanciato invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { data: null, error: errore };
    await expect(smontaPneumatici(IDS, '2026-12-05')).rejects.toBe(errore);
  });

  it('con meno righe di ids lancia l’errore di salvataggio', async () => {
    finto.risultato = { data: [], error: null };
    const e = await smontaPneumatici(IDS, '2026-12-05').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as ErroreModulo).message).toBe(MSG_SALVA);
  });
});

describe('caricaControllo', () => {
  it('legge da controlli per id con maybeSingle e restituisce il dato', async () => {
    const dato = { id: 'c-1', note: 'ok' };
    finto.risultato = { data: dato, error: null };
    await expect(caricaControllo('c-1')).resolves.toBe(dato);
    expect(from).toHaveBeenCalledWith('controlli');
    expect(chiamate.slice(-2)).toEqual([['eq', 'id', 'c-1'], ['maybeSingle']]);
  });

  it('se il controllo non esiste restituisce null', async () => {
    finto.risultato = { data: null, error: null };
    await expect(caricaControllo('c-1')).resolves.toBeNull();
  });

  it('un errore viene lanciato invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaControllo('c-1')).rejects.toBe(errore);
  });
});
