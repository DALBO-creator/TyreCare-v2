import { csvClientiVeicoli, csvControlli, modelloCsv } from '@tyrecare/shared';
import type { Mappatura, RigaImport } from '@tyrecare/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, catena, chiamate, finto, from, rpc } from '../test/supabase-finto';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

vi.mock('./scarica', () => ({ scaricaCsv: vi.fn(), scaricaJson: vi.fn() }));

import { ErroreModulo } from './errori';
import {
  annullaImport,
  caricaControlliPerEsportazione,
  caricaImportPassati,
  caricaMappature,
  caricaPerEsportazione,
  eliminaMappatura,
  importaClientiVeicoli,
  salvaMappatura,
  scaricaClientiVeicoli,
  scaricaControlli,
  scaricaModello,
} from './importa';
import { scaricaCsv } from './scarica';

beforeEach(() => azzeraFinto());

const ESITO = { veicoli_tolti: 3, clienti_tolti: 2, veicoli_tenuti: 1, clienti_tenuti: 0 };

describe('annullaImport', () => {
  it('chiama la funzione e restituisce i quattro numeri', async () => {
    rpc.mockResolvedValue({ data: ESITO, error: null });
    await expect(annullaImport('i1')).resolves.toEqual(ESITO);
    expect(rpc).toHaveBeenCalledWith('annulla_import', { p_import_id: 'i1' });
  });

  it.each([
    ['numero mancante', { ...ESITO, clienti_tenuti: undefined }],
    ['numero negativo', { ...ESITO, veicoli_tolti: -1 }],
    ['numero con decimali', { ...ESITO, clienti_tolti: 1.5 }],
    ['testo al posto del numero', { ...ESITO, veicoli_tenuti: '1' }],
    ['risposta nulla', null],
  ])('risposta non valida (%s): ErroreModulo', async (_nome, data) => {
    rpc.mockResolvedValue({ data, error: null });
    const e = await annullaImport('i1').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as Error).message).toBe(
      "Risposta inattesa dal server: ricarica la pagina per vedere com'è andata.",
    );
  });

  it.each([
    [
      'IMPORT_NON_ULTIMO',
      "Si può annullare solo l'ultimo import di clienti e veicoli, e ce n'è uno più recente: ricarica la pagina.",
    ],
    ['IMPORT_SCADUTO', 'Sono passati più di 7 giorni: questo import non si può più annullare.'],
    ['IMPORT_GIA_ANNULLATO', 'Questo import è già stato annullato: ricarica la pagina.'],
  ])('%s: messaggio in italiano e chiave nel codice', async (chiave, messaggio) => {
    rpc.mockResolvedValue({ data: null, error: { message: chiave, code: 'P0001' } });
    const e = await annullaImport('i1').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as Error).message).toBe(messaggio);
    expect((e as ErroreModulo).codice).toBe(chiave);
  });

  it('42501: solo il titolare', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Accesso riservato', code: '42501' } });
    await expect(annullaImport('i1')).rejects.toThrow(
      "Solo il titolare dell'officina può annullare un import.",
    );
  });

  it('errore sconosciuto: rilanciato', async () => {
    const errore = { message: 'boh', code: 'XX000' };
    rpc.mockResolvedValue({ data: null, error: errore });
    await expect(annullaImport('i1')).rejects.toBe(errore);
  });

  it("un messaggio come 'constructor' non è una chiave d'errore: passa invariato", async () => {
    const errore = { message: 'constructor' };
    rpc.mockResolvedValue({ data: null, error: errore });
    await expect(annullaImport('i1')).rejects.toBe(errore);
  });
});

const CONTEGGI = {
  clienti_nuovi: 2,
  clienti_aggiornati: 1,
  veicoli_nuovi: 3,
  veicoli_aggiornati: 0,
};

const CLIENTE = {
  codice_gestionale: 'C1',
  nome: 'Anna',
  cognome: 'Verdi',
  ragione_sociale: null,
  telefono: '333',
  email: null,
};
const VEICOLO = { targa: 'AB123CD', marca: 'Fiat', modello: 'Panda', anno: null, telaio: null };

describe('importaClientiVeicoli', () => {
  afterEach(() => vi.useRealTimers());

  const righe: RigaImport[] = [
    { numero: 2, cliente: CLIENTE, veicolo: VEICOLO },
    { numero: 3, cliente: CLIENTE, veicolo: null },
  ];
  const parametri = { officinaId: 'o1', righe, nomeFile: 'f.csv', scartate: 4, simula: true };

  it('manda p_righe senza il numero di riga e gli altri argomenti esatti', async () => {
    rpc.mockResolvedValue({ data: CONTEGGI, error: null, status: 200 });
    await expect(importaClientiVeicoli(parametri)).resolves.toEqual(CONTEGGI);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('importa_clienti_veicoli', {
      p_officina_id: 'o1',
      p_righe: [
        { cliente: CLIENTE, veicolo: VEICOLO },
        { cliente: CLIENTE, veicolo: null },
      ],
      p_nome_file: 'f.csv',
      p_righe_scartate: 4,
      p_simula: true,
    });
    const inviate = (rpc.mock.calls[0]?.[1] as { p_righe: object[] }).p_righe;
    expect(inviate).toStrictEqual([
      { cliente: CLIENTE, veicolo: VEICOLO },
      { cliente: CLIENTE, veicolo: null },
    ]);
    for (const r of inviate) expect(r).not.toHaveProperty('numero');
    expect(inviate[0]).not.toBe(righe[0]);
  });

  it('cliente nullo resta nullo e simula=false passa invariato', async () => {
    rpc.mockResolvedValue({ data: CONTEGGI, error: null, status: 200 });
    await importaClientiVeicoli({
      ...parametri,
      righe: [{ numero: 2, cliente: null, veicolo: VEICOLO }],
      simula: false,
    });
    expect(rpc).toHaveBeenCalledWith(
      'importa_clienti_veicoli',
      expect.objectContaining({
        p_righe: [{ cliente: null, veicolo: VEICOLO }],
        p_simula: false,
      }),
    );
  });

  it('dopo un errore di rete riprova una volta e restituisce i conteggi', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    rpc
      .mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' }, status: 0 })
      .mockResolvedValueOnce({ data: CONTEGGI, error: null, status: 200 });
    const risultato = importaClientiVeicoli(parametri);
    await vi.advanceTimersByTimeAsync(400);
    expect(await risultato).toEqual(CONTEGGI);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('errore del database: rilanciato senza ripetere la chiamata', async () => {
    const errore = { message: 'x', code: 'P0001' };
    rpc.mockResolvedValue({ data: null, error: errore, status: 400 });
    await expect(importaClientiVeicoli(parametri)).rejects.toBe(errore);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('caricaImportPassati', () => {
  it('filtra per officina, dal più recente, al massimo 10', async () => {
    const dati = [{ id: 'i1' }, { id: 'i2' }];
    finto.risultato = { data: dati, error: null };
    await expect(caricaImportPassati('o1')).resolves.toBe(dati);
    expect(from).toHaveBeenCalledWith('import_log');
    expect(chiamate).toEqual([
      ['select', '*'],
      ['eq', 'officina_id', 'o1'],
      ['order', 'created_at', { ascending: false }],
      ['limit', 10],
    ]);
  });

  it('errore: rilanciato', async () => {
    const errore = { message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaImportPassati('o1')).rejects.toBe(errore);
  });
});

describe('associazioni salvate', () => {
  const colonne: Mappatura = { targa: 'Targa auto', nome: 'Nome' };

  it('caricaMappature restituisce le colonne e ordina per ultima modifica', async () => {
    finto.risultato = {
      data: [{ id: 'm1', nome: 'Gestionale', colonne, updated_at: '2026-12-01T10:00:00Z' }],
      error: null,
    };
    await expect(caricaMappature('o1')).resolves.toEqual([
      { id: 'm1', nome: 'Gestionale', colonne, updated_at: '2026-12-01T10:00:00Z' },
    ]);
    expect(from).toHaveBeenCalledWith('import_mappature');
    expect(chiamate).toEqual([
      ['select', 'id, nome, colonne, updated_at'],
      ['eq', 'officina_id', 'o1'],
      ['order', 'updated_at', { ascending: false }],
    ]);
  });

  it('caricaMappature: errore rilanciato', async () => {
    const errore = { message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaMappature('o1')).rejects.toBe(errore);
  });

  it('salvaMappatura toglie gli spazi dal nome e sostituisce per officina e nome', async () => {
    await salvaMappatura('o1', '  Gestionale  ', colonne);
    expect(from).toHaveBeenCalledWith('import_mappature');
    expect(chiamate).toEqual([
      [
        'upsert',
        { officina_id: 'o1', nome: 'Gestionale', colonne },
        { onConflict: 'officina_id,nome' },
      ],
    ]);
  });

  it('salvaMappatura: errore rilanciato', async () => {
    const errore = { message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(salvaMappatura('o1', 'a', colonne)).rejects.toBe(errore);
  });

  it('eliminaMappatura cancella per id', async () => {
    await eliminaMappatura('m1');
    expect(from).toHaveBeenCalledWith('import_mappature');
    expect(chiamate).toEqual([['delete'], ['eq', 'id', 'm1']]);
  });

  it('eliminaMappatura: errore rilanciato', async () => {
    const errore = { message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(eliminaMappatura('m1')).rejects.toBe(errore);
  });
});

describe('caricaPerEsportazione', () => {
  it('legge clienti e veicoli a pagine da 1000, con order(id) prima di range', async () => {
    const registro: Record<string, [number, number][]> = {};
    const righeDi = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));
    from.mockImplementation((tabella: string) => {
      const c = catena();
      let ordinata = false;
      let range: [number, number] = [-1, -1];
      c.order = (...args: unknown[]) => {
        chiamate.push(['order', tabella, ...args]);
        ordinata = true;
        return c;
      };
      c.range = (da: number, a: number) => {
        chiamate.push(['range', tabella, da, a]);
        expect(ordinata).toBe(true);
        (registro[tabella] ??= []).push([da, a]);
        range = [da, a];
        return c;
      };
      c.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve({
          data: range[0] === 0 ? righeDi(1000) : range[0] === 1000 ? righeDi(1) : [],
          error: null,
        }).then(ok);
      return c;
    });

    const { clienti, veicoli } = await caricaPerEsportazione('o1');

    expect(clienti).toHaveLength(1001);
    expect(veicoli).toHaveLength(1001);
    expect(from).toHaveBeenCalledWith('clienti_officina');
    expect(from).toHaveBeenCalledWith('veicoli');
    expect(registro).toEqual({
      clienti_officina: [
        [0, 999],
        [1000, 1999],
      ],
      veicoli: [
        [0, 999],
        [1000, 1999],
      ],
    });
    expect(chiamate).toContainEqual(['eq', 'officina_id', 'o1']);
    // un order('id') per pagina letta, prima del rispettivo range
    for (const tabella of ['clienti_officina', 'veicoli']) {
      expect(chiamate.filter(([m, t]) => m === 'order' && t === tabella)).toEqual([
        ['order', tabella, 'id'],
        ['order', tabella, 'id'],
      ]);
    }
  });
});

describe('caricaControlliPerEsportazione', () => {
  const riga = {
    battistrada_mm: 6.5,
    pressione_bar: 2.3,
    usura: 'BUONA',
    danni: 'nessuno',
    controlli: { codice_documento: 'D-1', eseguito_il: '2026-02-01', km: 42000, note: 'ok' },
    pneumatici: {
      posizione: 'ANT_SX',
      stagione: 'ESTIVO',
      misura: '205/55R16',
      marca: 'Pirelli',
      modello: 'Cinturato',
      dot: '2324',
    },
    veicoli: { targa: 'AB123CD' },
  };

  function pagine(seconda: unknown) {
    from.mockImplementation(() => {
      const c = catena();
      let da = -1;
      const originale = c.range as (a: number, b: number) => unknown;
      c.range = (a: number, b: number) => {
        da = a;
        return originale(a, b);
      };
      c.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(
          da === 0
            ? { data: Array.from({ length: 1000 }, () => riga), error: null }
            : da === 1000
              ? seconda
              : { data: [], error: null },
        ).then(ok);
      return c;
    });
  }

  it('legge a pagine da 1000 con order(controllo_id) e order(pneumatico_id) prima di ogni range', async () => {
    pagine({ data: [riga], error: null });

    const misure = await caricaControlliPerEsportazione('o1');

    expect(misure).toHaveLength(1001);
    expect(from).toHaveBeenCalledWith('misure_pneumatico');
    expect(chiamate).toContainEqual(['eq', 'officina_id', 'o1']);
    expect(chiamate.filter(([m]) => m === 'order' || m === 'range')).toEqual([
      ['order', 'controllo_id'],
      ['order', 'pneumatico_id'],
      ['range', 0, 999],
      ['order', 'controllo_id'],
      ['order', 'pneumatico_id'],
      ['range', 1000, 1999],
    ]);
  });

  it('il select nomina le tre relazioni con la chiave esterna (altrimenti PostgREST è ambiguo)', async () => {
    pagine({ data: [], error: null });
    await caricaControlliPerEsportazione('o1');
    const selezione = chiamate.find(([m]) => m === 'select')?.[1] as string;
    expect(selezione).toContain('controlli!misure_pneumatico_controllo_id_veicolo_id_fkey(');
    expect(selezione).toContain('pneumatici!misure_pneumatico_pneumatico_id_veicolo_id_fkey(');
    expect(selezione).toContain('veicoli!misure_pneumatico_veicolo_id_officina_id_fkey(targa)');
  });

  it('una riga con i tre oggetti annidati diventa la misura piatta con i 15 campi', async () => {
    pagine({ data: [riga], error: null });
    const misure = await caricaControlliPerEsportazione('o1');
    expect(misure[0]).toEqual({
      codice_documento: 'D-1',
      targa: 'AB123CD',
      eseguito_il: '2026-02-01',
      km: 42000,
      posizione: 'ANT_SX',
      battistrada_mm: 6.5,
      pressione_bar: 2.3,
      usura: 'BUONA',
      danni: 'nessuno',
      stagione: 'ESTIVO',
      misura: '205/55R16',
      marca: 'Pirelli',
      modello: 'Cinturato',
      dot: '2324',
      note: 'ok',
    });
  });

  it('errore di una pagina: lanciato', async () => {
    const errore = { message: 'pagina 2 rotta' };
    pagine({ data: null, error: errore });
    await expect(caricaControlliPerEsportazione('o1')).rejects.toBe(errore);
  });
});

describe('nomi e testo dei file scaricati', () => {
  beforeEach(() => {
    vi.mocked(scaricaCsv).mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-15T10:00:00Z'));
    from.mockImplementation(() => catena());
    finto.risultato = { data: [], error: null };
  });
  afterEach(() => vi.useRealTimers());

  it('scaricaControlli: nome con la data di oggi e testo che finisce con \r\n', async () => {
    await scaricaControlli('o1');
    expect(scaricaCsv).toHaveBeenCalledTimes(1);
    const [nome, testo] = vi.mocked(scaricaCsv).mock.calls[0] ?? [];
    expect(nome).toBe('tyrecare-controlli-2026-03-15.csv');
    expect(testo).toBe(`${csvControlli([])}\r\n`);
    expect(testo?.endsWith('\r\n')).toBe(true);
  });

  it('scaricaClientiVeicoli: nome con la data di oggi e testo che finisce con \r\n', async () => {
    await scaricaClientiVeicoli('o1');
    expect(scaricaCsv).toHaveBeenCalledTimes(1);
    const [nome, testo] = vi.mocked(scaricaCsv).mock.calls[0] ?? [];
    expect(nome).toBe('tyrecare-clienti-veicoli-2026-03-15.csv');
    expect(testo).toBe(`${csvClientiVeicoli([], [])}\r\n`);
    expect(testo?.endsWith('\r\n')).toBe(true);
  });

  it('scaricaModello: nome fisso e testo del modello che finisce con \r\n', () => {
    scaricaModello();
    expect(scaricaCsv).toHaveBeenCalledTimes(1);
    const [nome, testo] = vi.mocked(scaricaCsv).mock.calls[0] ?? [];
    expect(nome).toBe('tyrecare-clienti-veicoli.csv');
    expect(testo).toBe(`${modelloCsv()}\r\n`);
    expect(testo?.endsWith('\r\n')).toBe(true);
  });
});
