// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_officina from '../lib/officina';
import type * as M_profilo from '../lib/profilo';
import type * as M_comune from './comune';

// Le icone creano SVG con `document`: qui bastano segnaposto
vi.mock('../ui/icone', () => ({ icona: () => '<svg></svg>' }));

const {
  caricaControllo,
  caricaDatiUtente,
  eliminaControllo,
  getSupabase,
  modificaControllo,
  vaiConConferma,
} = vi.hoisted(() => ({
  caricaControllo: vi.fn(),
  caricaDatiUtente: vi.fn(),
  eliminaControllo: vi.fn(),
  getSupabase: vi.fn(() => ({})),
  modificaControllo: vi.fn(),
  vaiConConferma: vi.fn(),
}));

vi.mock('../lib/officina', async (importOriginal) => ({
  ...(await importOriginal<typeof M_officina>()),
  caricaControllo,
  modificaControllo,
  eliminaControllo,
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
vi.mock('../lib/supabase', () => ({ getSupabase, chiaveSessione: () => 'chiave' }));
vi.mock('./comune', async (importOriginal) => ({
  ...(await importOriginal<typeof M_comune>()),
  vaiConConferma,
}));

import { ErroreModulo } from '../lib/errori';
import type { ControlloDaCorreggere, Pneumatico } from '../lib/officina';
import { mostraModificaControllo } from './modifica-controllo';

const ID_CONTROLLO = '11111111-1111-4111-8111-111111111111';

const ruota = (posizione: Pneumatico['posizione']): Pneumatico => ({
  id: `p-${posizione}`,
  veicolo_id: 'v1',
  officina_id: 'o1',
  posizione,
  stagione: 'ESTIVO',
  marca: 'Michelin',
  modello: 'Primacy',
  misura: '205/55 R16',
  dot: null,
  montato_il: '2026-01-01',
  smontato_il: null,
  origine: 'APP',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

// Le misure arrivano in ordine sparso: la pagina le mette in ordine di posizione
const controllo = (officinaId = 'o1'): ControlloDaCorreggere => ({
  id: ID_CONTROLLO,
  veicolo_id: 'v1',
  officina_id: officinaId,
  eseguito_il: '2026-11-10',
  km: 41250,
  note: 'Tutto a posto',
  veicolo: { targa: 'AB123CD' },
  misure: [
    {
      battistrada_mm: 3.5,
      pressione_bar: null,
      usura: null,
      danni: '',
      pneumatico: ruota('POST_SX'),
    },
    {
      battistrada_mm: 5.5,
      pressione_bar: 2.3,
      usura: 'REGOLARE',
      danni: 'Piccolo taglio',
      pneumatico: ruota('ANT_SX'),
    },
  ],
});

const campoDi = (nome: string) => document.querySelector<HTMLInputElement>(`[name="${nome}"]`)!;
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
const riquadroErrore = () => document.querySelector<HTMLElement>('[data-errore-modulo]')!;

const monta = async (id: string | null = ID_CONTROLLO) => {
  history.replaceState(
    null,
    '',
    id === null ? '/controllo/modifica' : `/controllo/modifica?id=${id}`,
  );
  const app = document.createElement('div');
  document.body.append(app);
  await mostraModificaControllo(app);
  return app;
};

beforeAll(() => {
  // happy-dom: showModal/close minimi se mancano
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
});
beforeEach(() => {
  caricaControllo.mockResolvedValue(controllo());
  caricaDatiUtente.mockResolvedValue({ officine: [{ officina: { id: 'o1' } }] });
  modificaControllo.mockResolvedValue(undefined);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Modifica controllo', () => {
  it('riempie i campi con i valori del controllo, ruote in ordine di posizione', async () => {
    await monta();
    expect(caricaControllo).toHaveBeenCalledExactlyOnceWith(ID_CONTROLLO);
    expect(document.querySelector('h1')?.textContent).toContain('Correggi controllo');
    expect(campoDi('eseguito_il').value).toBe('2026-11-10');
    expect(campoDi('km').value).toBe('41250');
    expect(campoDi('note').value).toBe('Tutto a posto');
    expect(campoDi('mm_ANT_SX').value).toBe('5,5');
    expect(campoDi('bar_ANT_SX').value).toBe('2,3');
    expect(campoDi('danni_ANT_SX').value).toBe('Piccolo taglio');
    expect(campoDi('mm_POST_SX').value).toBe('3,5');
    expect(campoDi('bar_POST_SX').value).toBe('');
    const nomiMm = [...document.querySelectorAll<HTMLInputElement>('[name^="mm_"]')].map(
      (e) => e.name,
    );
    expect(nomiMm).toEqual(['mm_ANT_SX', 'mm_POST_SX']);
  });

  it('invio con un valore cambiato: modificaControllo una volta e conferma', async () => {
    await monta();
    scrivi('mm_POST_SX', '2,5');
    await invia();
    expect(modificaControllo).toHaveBeenCalledExactlyOnceWith(ID_CONTROLLO, {
      eseguito_il: '2026-11-10',
      km: 41250,
      note: 'Tutto a posto',
      misure: [
        {
          posizione: 'ANT_SX',
          battistrada_mm: 5.5,
          pressione_bar: 2.3,
          usura: 'REGOLARE',
          danni: 'Piccolo taglio',
        },
        { posizione: 'POST_SX', battistrada_mm: 2.5, pressione_bar: null, usura: null, danni: '' },
      ],
    });
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      '/veicolo?id=v1',
      'Controllo aggiornato.',
    );
  });

  it('controllo assente: pagina "non trovato" e nessun modulo', async () => {
    caricaControllo.mockResolvedValue(null);
    await monta();
    expect(document.querySelector('h1')?.textContent).toBe('Controllo non trovato');
    expect(document.querySelector('form')).toBeNull();
  });

  it('controllo di un\'altra officina: "non trovato" e nessun modulo', async () => {
    caricaControllo.mockResolvedValue(controllo('o2'));
    await monta();
    expect(document.querySelector('h1')?.textContent).toBe('Controllo non trovato');
    expect(document.querySelector('form')).toBeNull();
  });

  it('id non valido: "non trovato" senza interrogare i dati', async () => {
    await monta('non-un-uuid');
    expect(document.querySelector('h1')?.textContent).toBe('Controllo non trovato');
    expect(caricaControllo).not.toHaveBeenCalled();
    expect(document.querySelector('form')).toBeNull();
  });

  it('errore di salvataggio: messaggio nel riquadro e nessuna conferma', async () => {
    modificaControllo.mockRejectedValue(new Error('boom'));
    await monta();
    await invia();
    expect(modificaControllo).toHaveBeenCalledTimes(1);
    expect(riquadroErrore().hidden).toBe(false);
    expect(riquadroErrore().textContent?.trim()).toBe(
      'Qualcosa è andato storto. Riprova tra poco.',
    );
    expect(vaiConConferma).not.toHaveBeenCalled();
  });
});

describe('Modifica controllo: elimina', () => {
  const TITOLO = 'Eliminare il controllo del 10 novembre 2026?';
  const dialogo = () => document.querySelector<HTMLDialogElement>('dialog');
  const dentro = (selettore: string) => dialogo()!.querySelector<HTMLButtonElement>(selettore)!;
  const apriDialogo = async () => {
    await monta();
    document.querySelector<HTMLButtonElement>('[data-elimina]')!.click();
  };
  const conferma = async () => {
    dentro('[data-conferma]').click();
    await vi.waitFor(() => expect(dentro('[data-conferma]').disabled).toBe(false));
  };

  it('il pulsante apre il dialogo con il titolo del controllo', async () => {
    await apriDialogo();
    expect(dialogo()!.open).toBe(true);
    expect(dialogo()!.querySelector('h2')!.textContent).toBe(TITOLO);
    expect(dentro('[data-conferma]').textContent).toContain('Elimina controllo');
  });

  it('Annulla chiude il dialogo senza eliminare', async () => {
    await apriDialogo();
    const aperto = dialogo()!;
    dentro('[data-annulla]').click();
    expect(aperto.open).toBe(false);
    expect(eliminaControllo).not.toHaveBeenCalled();
    expect(vaiConConferma).not.toHaveBeenCalled();
  });

  it('conferma: elimina il controllo una volta e torna alla scheda', async () => {
    eliminaControllo.mockResolvedValue(undefined);
    await apriDialogo();
    dentro('[data-conferma]').click();
    await vi.waitFor(() => expect(vaiConConferma).toHaveBeenCalledTimes(1));
    expect(eliminaControllo).toHaveBeenCalledExactlyOnceWith(ID_CONTROLLO);
    expect(vaiConConferma).toHaveBeenCalledWith('/veicolo?id=v1', 'Controllo eliminato.');
  });

  it("senza permessi: l'errore resta nel dialogo, aperto, e non si cambia pagina", async () => {
    // Percorso d'origine: la vera eliminaControllo lancia ErroreModulo se la riga esiste ancora
    const vera = (await vi.importActual<typeof M_officina>('../lib/officina')).eliminaControllo;
    eliminaControllo.mockImplementationOnce(vera);
    const ancoraLi = { id: ID_CONTROLLO };
    getSupabase.mockReturnValue({
      from: () => ({
        delete: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }),
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: ancoraLi, error: null }) }),
        }),
      }),
    });
    try {
      await apriDialogo();
      await conferma();
      expect(dialogo()!.open).toBe(true);
      const errore = dialogo()!.querySelector<HTMLElement>('[role="alert"]')!;
      expect(errore.hidden).toBe(false);
      expect(errore.textContent!.trim()).toBe('Non hai i permessi per eliminare questo controllo.');
      expect(vaiConConferma).not.toHaveBeenCalled();
    } finally {
      getSupabase.mockImplementation(() => ({}));
    }
  });

  it('salvataggio rifiutato con un ErroreModulo: il suo testo nel riquadro, niente conferma', async () => {
    // modificaControllo vera rilancia l'errore grezzo di Supabase: qui l'ErroreModulo è costruito
    // come lo costruiscono le altre funzioni di lib/officina (solo messaggio)
    modificaControllo.mockRejectedValue(new ErroreModulo('Non hai i permessi per correggere.'));
    await monta();
    await invia();
    expect(modificaControllo).toHaveBeenCalledTimes(1);
    expect(riquadroErrore().hidden).toBe(false);
    expect(riquadroErrore().textContent?.trim()).toBe('Non hai i permessi per correggere.');
    expect(vaiConConferma).not.toHaveBeenCalled();
  });
});
