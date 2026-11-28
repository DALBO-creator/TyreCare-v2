// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_officina from '../lib/officina';
import type * as M_profilo from '../lib/profilo';
import type * as M_comune from './comune';

// Le icone creano SVG con `document`: qui bastano segnaposto
vi.mock('../ui/icone', () => ({ icona: () => '<svg></svg>' }));

const {
  aggiorna,
  caricaClienti,
  caricaDatiUtente,
  caricaSchedaDaUrl,
  gestisciErroreCaricamento,
  vaiConConferma,
} = vi.hoisted(() => ({
  aggiorna: vi.fn(),
  caricaClienti: vi.fn(),
  caricaDatiUtente: vi.fn(),
  caricaSchedaDaUrl: vi.fn(),
  gestisciErroreCaricamento: vi.fn(),
  vaiConConferma: vi.fn(),
}));

// `modificaVeicolo` resta vera e scrive su un Supabase finto: l'errore di targa doppia parte dal codice
// del database e non da un `ErroreModulo` scritto nel test
vi.mock('../lib/officina', async (importOriginal) => ({
  ...(await importOriginal<typeof M_officina>()),
  caricaClienti,
}));
vi.mock('../lib/profilo', async (importOriginal) => ({
  ...(await importOriginal<typeof M_profilo>()),
  caricaDatiUtente,
}));
vi.mock('../lib/router', () => ({
  visualizzazioneCorrente: () => 1,
  ancoraAttuale: () => true,
  vaiA: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      update: (valori: unknown) => ({
        eq: (colonna: string, id: string) => ({
          select: () => ({ single: () => aggiorna(valori, colonna, id) }),
        }),
      }),
    }),
  }),
  chiaveSessione: () => 'chiave',
}));
vi.mock('./comune', async (importOriginal) => ({
  ...(await importOriginal<typeof M_comune>()),
  gestisciErroreCaricamento,
  vaiConConferma,
}));
vi.mock('./veicolo', () => ({ caricaSchedaDaUrl }));

import { mostraModificaVeicolo } from './modifica-veicolo';

const ID_VEICOLO = '33333333-3333-4333-8333-333333333333';
const ID_OFFICINA = '22222222-2222-4222-8222-222222222222';
const ID_CLIENTE = '11111111-1111-4111-8111-111111111111';
const TARGA_DOPPIA = 'Questa targa è già registrata nella tua officina';
const TARGA_LUNGA = 'La targa ha da 2 a 10 lettere e cifre';

const veicolo = {
  id: ID_VEICOLO,
  officina_id: ID_OFFICINA,
  cliente_officina_id: ID_CLIENTE,
  targa: 'AB123CD',
  marca: 'Fiat',
  modello: 'Panda',
  anno: 2019,
  telaio: 'ZFA16900000123456',
  origine: 'APP',
  import_id: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const campoDi = (nome: string) =>
  document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${nome}"]`)!;
const scrivi = (nome: string, valore: string) => {
  const el = campoDi(nome);
  el.value = valore;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const invia = async () => {
  document
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
};
const erroreTarga = () => document.querySelector<HTMLElement>('#campo-targa-errore')!;
const pulsanteElimina = () => document.querySelector('[data-elimina]');

const monta = async () => {
  const app = document.createElement('div');
  document.body.append(app);
  await mostraModificaVeicolo(app);
  return app;
};

beforeEach(() => {
  caricaSchedaDaUrl.mockResolvedValue({ veicolo, cliente: null, pneumatici: [], controlli: [] });
  caricaClienti.mockResolvedValue([
    { id: ID_CLIENTE, nome: 'Mario', cognome: 'Rossi', ragione_sociale: null },
  ]);
  caricaDatiUtente.mockResolvedValue({
    officine: [{ officina: { id: ID_OFFICINA }, ruolo: 'TITOLARE' }],
  });
  aggiorna.mockResolvedValue({ error: null, status: 200 });
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Modifica veicolo', () => {
  it('riempie i campi con i dati del veicolo e il cliente selezionato', async () => {
    const app = await monta();
    expect(caricaSchedaDaUrl).toHaveBeenCalledExactlyOnceWith(app, 1);
    expect(caricaClienti).toHaveBeenCalledExactlyOnceWith(ID_OFFICINA);
    expect(document.querySelector('h1')?.textContent).toBe('Modifica veicolo');
    expect(campoDi('targa').value).toBe('AB123CD');
    expect(campoDi('marca').value).toBe('Fiat');
    expect(campoDi('modello').value).toBe('Panda');
    expect(campoDi('anno').value).toBe('2019');
    expect(campoDi('telaio').value).toBe('ZFA16900000123456');
    expect(campoDi('cliente_officina_id').value).toBe(ID_CLIENTE);
    expect(document.querySelector('a.btn')?.getAttribute('href')).toBe(`/veicolo?id=${ID_VEICOLO}`);
  });

  it('invio con la targa corretta: normalizzata, salvata una volta, poi conferma', async () => {
    await monta();
    scrivi('targa', 'ef 456 gh');
    await invia();
    expect(aggiorna).toHaveBeenCalledTimes(1);
    expect(aggiorna).toHaveBeenCalledWith(
      {
        targa: 'EF456GH',
        marca: 'Fiat',
        modello: 'Panda',
        anno: 2019,
        telaio: 'ZFA16900000123456',
        cliente_officina_id: ID_CLIENTE,
      },
      'id',
      ID_VEICOLO,
    );
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      `/veicolo?id=${ID_VEICOLO}`,
      'Dati del veicolo aggiornati.',
    );
  });

  it('targa oltre 10 caratteri: errore sul campo e nessun salvataggio', async () => {
    await monta();
    scrivi('targa', 'AB12345CDEF');
    await invia();
    expect(erroreTarga().textContent).toBe(TARGA_LUNGA);
    expect(campoDi('targa').getAttribute('aria-invalid')).toBe('true');
    expect(aggiorna).not.toHaveBeenCalled();
    expect(vaiConConferma).not.toHaveBeenCalled();
  });

  it('targa già presente (23505 del database): messaggio sul campo targa, nessuna conferma', async () => {
    aggiorna.mockResolvedValue({
      error: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "veicoli_officina_id_targa_key"',
      },
      status: 409,
    });
    await monta();
    scrivi('targa', 'EF456GH');
    await invia();
    // Un errore del database non è di rete: nessun secondo tentativo
    expect(aggiorna).toHaveBeenCalledTimes(1);
    expect(erroreTarga().textContent).toBe(TARGA_DOPPIA);
    expect(campoDi('targa').getAttribute('aria-invalid')).toBe('true');
    expect(vaiConConferma).not.toHaveBeenCalled();
  });

  it('«Elimina veicolo» c’è per il titolare e non per l’operatore', async () => {
    await monta();
    expect(pulsanteElimina()?.textContent?.trim()).toBe('Elimina veicolo');
    document.body.innerHTML = '';
    caricaDatiUtente.mockResolvedValue({
      officine: [{ officina: { id: ID_OFFICINA }, ruolo: 'OPERATORE' }],
    });
    await monta();
    expect(document.querySelector('form')).not.toBeNull();
    expect(pulsanteElimina()).toBeNull();
  });

  it('veicolo non trovato: nessun modulo e nessuna lettura dei clienti', async () => {
    caricaSchedaDaUrl.mockResolvedValue(null);
    await monta();
    expect(document.querySelector('form')).toBeNull();
    expect(caricaClienti).not.toHaveBeenCalled();
  });

  it('errore nel leggere i clienti: lo gestisce gestisciErroreCaricamento', async () => {
    const errore = new Error('rete');
    caricaClienti.mockRejectedValue(errore);
    const app = await monta();
    expect(gestisciErroreCaricamento).toHaveBeenCalledExactlyOnceWith(app, 1, errore);
    expect(document.querySelector('form')).toBeNull();
  });
});
