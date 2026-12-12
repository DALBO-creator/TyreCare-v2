import type { RigaControlloImport } from '@tyrecare/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, rpc } from '../test/supabase-finto';
import {
  importaControlli,
  leggiConteggiControlli,
  periodoDate,
  periodoSospetto,
} from './importa-controlli';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

const valido = {
  controlli_nuovi: 2,
  controlli_gia_presenti: 1,
  pneumatici_nuovi: 4,
  misure_nuove: 8,
  misure_saltate: 0,
  pneumatici_completati: 3,
  targhe_non_trovate: ['AB123CD'],
};

describe('leggiConteggiControlli', () => {
  it('legge la risposta della funzione SQL', () => {
    expect(leggiConteggiControlli(valido)).toEqual(valido);
  });

  it('senza targhe non trovate usa un elenco vuoto', () => {
    const senza: Record<string, unknown> = { ...valido };
    delete senza.targhe_non_trovate;
    expect(leggiConteggiControlli(senza).targhe_non_trovate).toEqual([]);
  });

  it('senza pneumatici_completati vale 0 (database non ancora aggiornato)', () => {
    const senza: Record<string, unknown> = { ...valido };
    delete senza.pneumatici_completati;
    expect(leggiConteggiControlli(senza).pneumatici_completati).toBe(0);
  });

  it.each([-1, 1.5, '2', null])('rifiuta pneumatici_completati = %j', (v) => {
    expect(() => leggiConteggiControlli({ ...valido, pneumatici_completati: v })).toThrow(
      /pneumatici_completati/,
    );
  });

  it.each([null, 'x', 3, [], undefined])('rifiuta %j', (dati) => {
    expect(() => leggiConteggiControlli(dati)).toThrow(/non valida/);
  });

  it('rifiuta un conteggio mancante, negativo o non intero', () => {
    expect(() => leggiConteggiControlli({ ...valido, misure_nuove: undefined })).toThrow(
      /misure_nuove/,
    );
    expect(() => leggiConteggiControlli({ ...valido, controlli_nuovi: -1 })).toThrow(
      /controlli_nuovi/,
    );
    expect(() => leggiConteggiControlli({ ...valido, pneumatici_nuovi: 1.5 })).toThrow(
      /pneumatici_nuovi/,
    );
  });

  it('rifiuta targhe che non sono testi', () => {
    expect(() => leggiConteggiControlli({ ...valido, targhe_non_trovate: [1] })).toThrow(
      /targhe_non_trovate/,
    );
    expect(() => leggiConteggiControlli({ ...valido, targhe_non_trovate: 'AB' })).toThrow(
      /targhe_non_trovate/,
    );
  });
});

describe('periodoDate', () => {
  it('senza righe è null', () => {
    expect(periodoDate([])).toBeNull();
  });
  it('con una riga da e a coincidono', () => {
    expect(periodoDate([{ data: '2026-03-05' }])).toEqual({ da: '2026-03-05', a: '2026-03-05' });
  });
  it('trova minimo e massimo con righe in disordine', () => {
    const righe = [{ data: '2026-05-01' }, { data: '2025-12-31' }, { data: '2026-09-14' }];
    expect(periodoDate(righe)).toEqual({ da: '2025-12-31', a: '2026-09-14' });
  });
  it('ignora le date vuote', () => {
    expect(periodoDate([{ data: '' }, { data: '2026-02-02' }])).toEqual({
      da: '2026-02-02',
      a: '2026-02-02',
    });
    expect(periodoDate([{ data: '' }])).toBeNull();
  });
});

describe('periodoSospetto', () => {
  const oggi = '2026-11-01';
  it('14 anni fa non è sospetto', () => {
    expect(periodoSospetto({ da: '2012-11-01', a: '2026-01-01' }, oggi)).toBe(false);
  });
  it('16 anni fa è sospetto', () => {
    expect(periodoSospetto({ da: '2010-11-01', a: '2026-01-01' }, oggi)).toBe(true);
  });
  it('esattamente 15 anni fa non è sospetto', () => {
    expect(periodoSospetto({ da: '2011-11-01', a: '2026-01-01' }, oggi)).toBe(false);
    expect(periodoSospetto({ da: '2011-10-31', a: '2026-01-01' }, oggi)).toBe(true);
  });
  it('senza periodo non è sospetto', () => {
    expect(periodoSospetto(null, oggi)).toBe(false);
  });
  it('il 29 febbraio non manda in errore', () => {
    expect(periodoSospetto({ da: '2009-02-28', a: '2024-01-01' }, '2024-02-29')).toBe(true);
    expect(periodoSospetto({ da: '2009-03-01', a: '2024-01-01' }, '2024-02-29')).toBe(false);
  });
});

describe('importaControlli', () => {
  const righe: RigaControlloImport[] = [
    {
      numero: 2,
      codice_documento: 'DOC-1',
      targa: 'AB123CD',
      data: '2026-03-10',
      km: 45000,
      posizione: 'ANT_SX',
      battistrada_mm: 5.5,
      pressione_bar: 2.2,
      usura: 'INTERNA',
      danni: 'Taglio sul fianco',
      stagione: 'INVERNALE',
      misura: '205/55 R16',
      marca: 'Michelin',
      modello: 'Alpin 6',
      dot: '2321',
      note: 'Da tenere sotto controllo',
    },
    {
      numero: 7,
      codice_documento: 'DOC-2',
      targa: 'EF456GH',
      data: '2026-04-01',
      km: null,
      posizione: 'POST_DX',
      battistrada_mm: 7,
      pressione_bar: null,
      usura: null,
      danni: '',
      stagione: null,
      misura: '195/65 R15',
      marca: 'Pirelli',
      modello: 'Cinturato',
      dot: null,
      note: '',
    },
  ];
  const righeAttese = [
    {
      codice_documento: 'DOC-1',
      targa: 'AB123CD',
      data: '2026-03-10',
      km: 45000,
      posizione: 'ANT_SX',
      battistrada_mm: 5.5,
      pressione_bar: 2.2,
      usura: 'INTERNA',
      danni: 'Taglio sul fianco',
      stagione: 'INVERNALE',
      misura: '205/55 R16',
      marca: 'Michelin',
      modello: 'Alpin 6',
      dot: '2321',
      note: 'Da tenere sotto controllo',
    },
    {
      codice_documento: 'DOC-2',
      targa: 'EF456GH',
      data: '2026-04-01',
      km: null,
      posizione: 'POST_DX',
      battistrada_mm: 7,
      pressione_bar: null,
      usura: null,
      danni: '',
      stagione: null,
      misura: '195/65 R15',
      marca: 'Pirelli',
      modello: 'Cinturato',
      dot: null,
      note: '',
    },
  ];
  const conteggi = {
    controlli_nuovi: 2,
    controlli_gia_presenti: 0,
    pneumatici_nuovi: 1,
    misure_nuove: 2,
    misure_saltate: 0,
    pneumatici_completati: 0,
    targhe_non_trovate: [],
  };
  const argomentiAttesi = (simula: boolean) => ({
    p_officina_id: 'off-santi-123',
    p_righe: righeAttese,
    p_nome_file: 'controlli-2026.xlsx',
    p_righe_scartate: 3,
    p_simula: simula,
  });
  const chiama = (simula: boolean) =>
    importaControlli({
      officinaId: 'off-santi-123',
      righe,
      nomeFile: 'controlli-2026.xlsx',
      scartate: 3,
      simula,
    });

  beforeEach(() => azzeraFinto());
  afterEach(() => vi.useRealTimers());

  it.each([true, false])(
    'chiama importa_controlli con gli argomenti giusti (simula=%s)',
    async (simula) => {
      rpc.mockResolvedValue({ data: conteggi, error: null, status: 200 });
      await chiama(simula);
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith('importa_controlli', argomentiAttesi(simula));
    },
  );

  it('toglie il numero di riga dalle righe inviate senza modificare quelle passate', async () => {
    rpc.mockResolvedValue({ data: conteggi, error: null, status: 200 });
    await chiama(true);
    const inviate = rpc.mock.calls[0]?.[1].p_righe as Record<string, unknown>[];
    expect(inviate).toEqual(righeAttese);
    expect(inviate.some((r) => 'numero' in r)).toBe(false);
    expect(righe.map((r) => r.numero)).toEqual([2, 7]);
  });

  it('restituisce i conteggi letti dalla risposta', async () => {
    const risposta = { ...conteggi, pneumatici_completati: 4, targhe_non_trovate: ['ZZ999ZZ'] };
    rpc.mockResolvedValue({ data: risposta, error: null, status: 200 });
    await expect(chiama(false)).resolves.toEqual(risposta);
  });

  it('rifiuta una risposta di forma sbagliata', async () => {
    rpc.mockResolvedValue({ data: {}, error: null, status: 200 });
    await expect(chiama(false)).rejects.toThrow("Risposta dell'import non valida");
  });

  it("lancia l'errore del database invariato, senza riprovare", async () => {
    const errore = { code: 'P0001', message: 'X' };
    rpc.mockResolvedValue({ data: null, error: errore, status: 400 });
    await expect(chiama(false)).rejects.toBe(errore);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('dopo un errore di rete ripete la chiamata con gli stessi argomenti', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    rpc
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'TypeError: Failed to fetch', code: '' },
        status: 0,
      })
      .mockResolvedValueOnce({ data: conteggi, error: null, status: 200 });
    const promessa = chiama(false);
    // Lascia girare le microattività: il primo tentativo è partito e il secondo attende il timer
    await vi.advanceTimersByTimeAsync(0);
    expect(rpc).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(400);
    await expect(promessa).resolves.toEqual(conteggi);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0]);
    expect(rpc.mock.calls[1]).toEqual(['importa_controlli', argomentiAttesi(false)]);
  });
});
