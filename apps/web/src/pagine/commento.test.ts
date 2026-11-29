// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_profilo from '../lib/profilo';
import type * as M_router from '../lib/router';
import type * as M_pagina_profilo from './profilo';
import { COMMENTO_MAX } from '@tyrecare/shared';

const { caricaDatiUtente, insert, tornaAlProfilo } = vi.hoisted(() => ({
  caricaDatiUtente: vi.fn(),
  insert: vi.fn(),
  tornaAlProfilo: vi.fn(),
}));

vi.mock('../lib/profilo', async (importOriginal) => ({
  ...(await importOriginal<typeof M_profilo>()),
  caricaDatiUtente,
}));
vi.mock('../lib/router', async (importOriginal) => ({
  ...(await importOriginal<typeof M_router>()),
  visualizzazioneCorrente: () => 1,
  ancoraAttuale: () => true,
}));
vi.mock('./profilo', async (importOriginal) => ({
  ...(await importOriginal<typeof M_pagina_profilo>()),
  tornaAlProfilo,
}));
// Si finge solo il livello Supabase: `inviaCommento` resta vero
vi.mock('../lib/supabase', () => ({
  getSupabase: () => ({ from: () => ({ insert }) }),
  chiaveSessione: () => 'chiave',
}));

import { mostraCommento } from './commento';

const ID_OFFICINA = '22222222-2222-4222-8222-222222222222';

const utente = (officine: unknown[]) => ({ email: 'c@example.com', profilo: {}, officine });

const monta = async (ricerca = '') => {
  history.replaceState(null, '', `/commento${ricerca}`);
  document.body.innerHTML = '<div id="app"></div>';
  await mostraCommento(document.getElementById('app')!);
};

const area = () => document.querySelector<HTMLTextAreaElement>('textarea[name="testo"]')!;
const invia = () => document.querySelector('form')!.requestSubmit();
const riquadro = () => document.querySelector<HTMLElement>('[data-errore-modulo]')!;

beforeEach(() => {
  caricaDatiUtente.mockReset().mockResolvedValue(utente([]));
  insert.mockReset().mockResolvedValue({ error: null, status: 201 });
  tornaAlProfilo.mockReset();
  localStorage.clear();
});

describe('pagina Invia un commento', () => {
  it('se i dati non si caricano mostra l’errore di caricamento e nessun modulo', async () => {
    caricaDatiUtente.mockRejectedValue(new Error('rete'));
    await monta();
    expect(document.querySelector('[role="alert"]')!.textContent!.trim()).toBe(
      'Non riusciamo a caricare i tuoi dati. Controlla la connessione e riprova.',
    );
    expect(document.querySelector('form')).toBeNull();
  });

  it('con il testo vuoto mostra l’errore dello schema e non invia nulla', async () => {
    await monta();
    invia();
    await vi.waitFor(() => expect(area().getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById('campo-testo-errore')!.textContent).toBe(
      'Scrivi almeno 3 caratteri',
    );
    expect(insert).not.toHaveBeenCalled();
    expect(tornaAlProfilo).not.toHaveBeenCalled();
  });

  it('il contatore segue i caratteri scritti', async () => {
    await monta();
    const contatore = document.querySelector('[data-contatore]')!;
    expect(contatore.textContent).toBe(`0 / ${COMMENTO_MAX}`);
    area().value = 'Ottima app';
    area().dispatchEvent(new Event('input', { bubbles: true }));
    expect(contatore.textContent).toBe(`10 / ${COMMENTO_MAX}`);
  });

  it('un cliente senza officine invia con officina nulla e percorso preso da «?da=»', async () => {
    await monta('?da=/garage');
    area().value = 'Ottima app';
    invia();
    await vi.waitFor(() => expect(tornaAlProfilo).toHaveBeenCalledTimes(1));
    expect(tornaAlProfilo).toHaveBeenCalledWith('Grazie, abbiamo ricevuto il tuo commento.');
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0]![0]).toMatchObject({
      testo: 'Ottima app',
      officina_id: null,
      percorso: '/garage',
    });
  });

  it('senza «?da=» il percorso è vuoto; chi ha un’officina scrive a suo nome', async () => {
    caricaDatiUtente.mockResolvedValue(
      utente([
        { ruolo: 'TITOLARE', officina: { id: ID_OFFICINA, ragione_sociale: 'Gomme Rossi' } },
      ]),
    );
    await monta();
    area().value = '  Un’idea  ';
    invia();
    await vi.waitFor(() => expect(tornaAlProfilo).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0]![0]).toMatchObject({
      testo: 'Un’idea',
      officina_id: ID_OFFICINA,
      percorso: '',
    });
  });

  it('TROPPI_COMMENTI mostra il messaggio tradotto e non torna al profilo', async () => {
    insert.mockResolvedValue({
      error: { code: 'P0001', message: 'TROPPI_COMMENTI' },
      status: 400,
    });
    await monta();
    area().value = 'Ottima app';
    invia();
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent).toBe('Hai mandato molti commenti oggi: riprova domani.');
    expect(tornaAlProfilo).not.toHaveBeenCalled();
  });
});
