import { beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, chiamate, finto, from } from '../test/supabase-finto';
import { caricaAbbonamento } from './abbonamento';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

// Copia di `COLONNE` di `abbonamento.ts` (non esportata): se cambia, il test deve cadere.
const COLONNE =
  'piano, stato, prova_fino_al, iniziato_il, scade_il, installazione_pagata, installazione_pagata_il, importo_concordato';

const RIGA = {
  piano: 'ANNUALE',
  stato: 'ATTIVO',
  prova_fino_al: '2026-11-30',
  iniziato_il: '2026-12-01',
  scade_il: '2027-11-30',
  installazione_pagata: true,
  installazione_pagata_il: '2026-12-02',
  importo_concordato: 39.5,
};

beforeEach(() => {
  azzeraFinto();
});

describe('caricaAbbonamento', () => {
  it('legge la riga dell’officina: tabella, colonne, filtro e maybeSingle (in quest’ordine)', async () => {
    finto.risultato = { data: RIGA, error: null };

    await caricaAbbonamento('off-1');

    expect(from).toHaveBeenCalledWith('abbonamenti');
    expect(chiamate).toEqual([
      ['select', COLONNE],
      ['eq', 'officina_id', 'off-1'],
      ['maybeSingle'],
    ]);
  });

  it('nessuna riga: restituisce null', async () => {
    finto.risultato = { data: null, error: null };

    expect(await caricaAbbonamento('off-1')).toBeNull();
  });

  it('errore: lo lancia invariato', async () => {
    const err = { code: '42501', message: 'x' };
    finto.risultato = { data: null, error: err };

    await expect(caricaAbbonamento('off-1')).rejects.toBe(err);
  });

  it('piano e stato validi restano, e gli altri campi passano invariati', async () => {
    finto.risultato = { data: { ...RIGA }, error: null };

    expect(await caricaAbbonamento('off-1')).toEqual(RIGA);
  });

  it('piano e stato sconosciuti: MENSILE e SCADUTO, gli altri campi invariati', async () => {
    finto.risultato = { data: { ...RIGA, piano: 'SETTIMANALE', stato: 'BOH' }, error: null };

    expect(await caricaAbbonamento('off-1')).toEqual({
      ...RIGA,
      piano: 'MENSILE',
      stato: 'SCADUTO',
    });
  });

  it('solo il piano sconosciuto: lo stato valido resta', async () => {
    finto.risultato = { data: { ...RIGA, piano: 'SETTIMANALE' }, error: null };

    expect(await caricaAbbonamento('off-1')).toEqual({
      ...RIGA,
      piano: 'MENSILE',
      stato: 'ATTIVO',
    });
  });

  it('solo lo stato sconosciuto: il piano valido resta', async () => {
    finto.risultato = { data: { ...RIGA, stato: 'BOH' }, error: null };

    expect(await caricaAbbonamento('off-1')).toEqual({
      ...RIGA,
      piano: 'ANNUALE',
      stato: 'SCADUTO',
    });
  });
});
