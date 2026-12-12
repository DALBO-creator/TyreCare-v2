// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formattaDataOra } from '../lib/admin';
import { ErroreModulo } from '../lib/errori';
import type * as M_admin_errori from '../lib/admin-errori';
import type { RigaErrore } from '../lib/admin-errori';
import type * as M_router from '../lib/router';
import type * as M_comune from './comune';

const { accessoAdmin, caricaErroriApp, eliminaGruppoErrori, gestisciErroreCaricamento } =
  vi.hoisted(() => ({
    accessoAdmin: vi.fn(),
    caricaErroriApp: vi.fn(),
    eliminaGruppoErrori: vi.fn(),
    gestisciErroreCaricamento: vi.fn(),
  }));

vi.mock('../lib/admin-errori', async (importOriginal) => ({
  ...(await importOriginal<typeof M_admin_errori>()),
  caricaErroriApp,
  eliminaGruppoErrori,
}));
vi.mock('./admin-comune', () => ({ accessoAdmin }));
vi.mock('../lib/router', async (importOriginal) => ({
  ...(await importOriginal<typeof M_router>()),
  visualizzazioneCorrente: () => 1,
  ancoraAttuale: () => true,
  mostraPagina: vi.fn(),
}));
vi.mock('./comune', async (importOriginal) => ({
  ...(await importOriginal<typeof M_comune>()),
  gestisciErroreCaricamento,
}));
vi.mock('../lib/supabase', () => ({ getSupabase: () => ({}), chiaveSessione: () => 'chiave' }));

import { mostraAdminErrori } from './admin-errori';

const UTENTE_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const UTENTE_B = 'bbbbbbbb-2222-4222-8222-222222222222';

function riga(extra: Partial<RigaErrore> = {}): RigaErrore {
  return {
    id: 'e1',
    autore_id: UTENTE_A,
    percorso: '/clienti',
    messaggio: 'Boom',
    dettaglio: '',
    versione: '1.2.3',
    agente: 'Firefox',
    created_at: '2026-11-20T10:30:00Z',
    ...extra,
  };
}

let app: HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  accessoAdmin.mockResolvedValue(true);
  app = document.createElement('div');
  document.body.replaceChildren(app);
});

const sommario = (): string =>
  app.querySelector('summary')!.textContent!.replace(/\s+/g, ' ').trim();

describe('pagina admin: Errori dell’app', () => {
  it('senza errori mostra il testo vuoto', async () => {
    caricaErroriApp.mockResolvedValue([]);
    await mostraAdminErrori(app);
    expect(app.querySelector('.tc-vuoto__titolo')?.textContent).toBe(
      'Nessun errore negli ultimi 30 giorni',
    );
    expect(app.querySelector('details')).toBeNull();
  });

  it('un gruppo: messaggio, «1 volta · ultima …» e «1 utente»', async () => {
    const r = riga();
    caricaErroriApp.mockResolvedValue([r]);
    await mostraAdminErrori(app);
    expect(app.querySelectorAll('details')).toHaveLength(1);
    expect(app.querySelector('summary strong')?.textContent).toBe('Boom');
    expect(sommario()).toContain(`1 volta · ultima ${formattaDataOra(r.created_at)} · 1 utente`);
  });

  it('più occorrenze: «3 volte», «2 utenti», ultima = la più recente', async () => {
    caricaErroriApp.mockResolvedValue([
      riga({ id: 'a', created_at: '2026-11-10T08:00:00Z' }),
      riga({ id: 'b', created_at: '2026-11-25T08:00:00Z', autore_id: UTENTE_B }),
      riga({ id: 'c', created_at: '2026-11-12T08:00:00Z' }),
    ]);
    await mostraAdminErrori(app);
    expect(sommario()).toContain(
      `3 volte · ultima ${formattaDataOra('2026-11-25T08:00:00Z')} · 2 utenti`,
    );
  });

  it('elenca percorsi e versioni del gruppo', async () => {
    caricaErroriApp.mockResolvedValue([
      riga({ id: 'a', percorso: '/clienti', versione: '1.0' }),
      riga({ id: 'b', percorso: '/agenda', versione: '1.1' }),
    ]);
    await mostraAdminErrori(app);
    expect(sommario()).toContain('Percorsi: /clienti, /agenda');
    expect(sommario()).toContain('Versioni: 1.0, 1.1');
  });

  it('gruppi diversi per messaggio, dal più recente', async () => {
    caricaErroriApp.mockResolvedValue([
      riga({ id: 'a', messaggio: 'Vecchio', created_at: '2026-11-01T08:00:00Z' }),
      riga({ id: 'b', messaggio: 'Nuovo', created_at: '2026-11-27T08:00:00Z' }),
    ]);
    await mostraAdminErrori(app);
    const messaggi = [...app.querySelectorAll('summary strong')].map((e) => e.textContent);
    expect(messaggi).toEqual(['Nuovo', 'Vecchio']);
  });

  it('percorso vuoto: «Percorso non indicato»; versione vuota: «versione n.d.»', async () => {
    caricaErroriApp.mockResolvedValue([riga({ percorso: '', versione: '' })]);
    await mostraAdminErrori(app);
    const occ = app.querySelector('details .tc-lista__riga')!.textContent!.replace(/\s+/g, ' ');
    expect(occ).toContain('Percorso non indicato');
    expect(occ).toContain('versione n.d.');
  });

  it('l’utente è abbreviato a 8 caratteri e l’id intero non compare', async () => {
    caricaErroriApp.mockResolvedValue([riga()]);
    await mostraAdminErrori(app);
    const occ = app.querySelector('details .tc-lista__riga')!.textContent!.replace(/\s+/g, ' ');
    expect(occ).toContain('utente aaaaaaaa ');
    expect(app.textContent).not.toContain(UTENTE_A);
  });

  it('il dettaglio compare in un <pre> solo se presente', async () => {
    caricaErroriApp.mockResolvedValue([riga({ dettaglio: 'stack: a -> b' })]);
    await mostraAdminErrori(app);
    expect(app.querySelector('pre')?.textContent).toBe('stack: a -> b');

    caricaErroriApp.mockResolvedValue([riga({ dettaglio: '' })]);
    await mostraAdminErrori(app);
    expect(app.querySelector('pre')).toBeNull();
  });

  it('accessoAdmin falso: nessun caricamento e nessun elenco', async () => {
    accessoAdmin.mockResolvedValue(false);
    await mostraAdminErrori(app);
    expect(accessoAdmin).toHaveBeenCalledWith(app, 1, "Errori dell'app");
    expect(caricaErroriApp).not.toHaveBeenCalled();
    expect(app.querySelector('details')).toBeNull();
    expect(app.querySelector('.tc-vuoto')).toBeNull();
  });

  it('errore di caricamento: lo passa a gestisciErroreCaricamento', async () => {
    const errore = new Error('rete');
    caricaErroriApp.mockRejectedValue(errore);
    await mostraAdminErrori(app);
    expect(gestisciErroreCaricamento).toHaveBeenCalledWith(app, 1, errore);
    expect(app.querySelector('details')).toBeNull();
  });

  describe('eliminazione di un gruppo', () => {
    const dialogo = () => document.querySelector<HTMLDialogElement>('dialog.tc-dialogo');
    const clic = (el: Element | null | undefined) => (el as HTMLElement).click();
    const attendi = () => new Promise((r) => setTimeout(r, 0));
    const testo = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
    const pulsanti = () => [...app.querySelectorAll<HTMLElement>('[data-elimina-gruppo]')];
    const messaggi = () => [...app.querySelectorAll('summary strong')].map((e) => e.textContent);

    const DUE_GRUPPI = [
      riga({ id: 'a', messaggio: 'Vecchio', created_at: '2026-11-01T08:00:00Z' }),
      riga({ id: 'b', messaggio: 'Nuovo', created_at: '2026-11-27T08:00:00Z' }),
      riga({ id: 'c', messaggio: 'Nuovo', created_at: '2026-11-26T08:00:00Z' }),
    ];

    it('un pulsante per gruppo, dentro details e fuori da summary', async () => {
      caricaErroriApp.mockResolvedValue(DUE_GRUPPI);
      await mostraAdminErrori(app);
      expect(pulsanti()).toHaveLength(2);
      expect(pulsanti().map(testo)).toEqual(['Elimina questi errori', 'Elimina questi errori']);
      for (const p of pulsanti()) {
        expect(p.closest('details')).not.toBeNull();
        expect(p.closest('summary')).toBeNull();
      }
    });

    it('nessun pulsante senza errori', async () => {
      caricaErroriApp.mockResolvedValue([]);
      await mostraAdminErrori(app);
      expect(pulsanti()).toHaveLength(0);
    });

    it('dialogo: testo esatto, senza il numero delle occorrenze dei 30 giorni', async () => {
      caricaErroriApp.mockResolvedValue(DUE_GRUPPI);
      await mostraAdminErrori(app);
      clic(pulsanti()[0]);
      expect(testo(dialogo()!.querySelector('h2')!)).toBe('Eliminare questi errori?');
      // «Nuovo» ha 2 occorrenze: il numero non deve comparire (ne vengono cancellate anche di più vecchie)
      expect(testo(dialogo()!.querySelector('#tc-dialogo-testo')!)).toBe(
        'Elimini tutte le segnalazioni di «Nuovo», anche quelle più vecchie di 30 giorni? Non si possono recuperare.',
      );
      expect(testo(dialogo()!.querySelector('[data-conferma]')!)).toBe('Elimina');
      clic(dialogo()!.querySelector('[data-annulla]'));
      clic(pulsanti()[1]);
      expect(testo(dialogo()!.querySelector('#tc-dialogo-testo')!)).toBe(
        'Elimini tutte le segnalazioni di «Vecchio», anche quelle più vecchie di 30 giorni? Non si possono recuperare.',
      );
    });

    const avvisi = () => [...app.querySelectorAll<HTMLElement>('[role=status].tc-avviso')];

    it('esito: «Eliminata 1 segnalazione.» al singolare, nessun avviso prima', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      expect(pulsanti()).toHaveLength(2);
      expect(avvisi()).toHaveLength(0);
      eliminaGruppoErrori.mockResolvedValueOnce(1);
      caricaErroriApp.mockResolvedValueOnce([DUE_GRUPPI[0]]);
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(avvisi()).toHaveLength(1);
      expect(testo(avvisi()[0]!)).toBe('Eliminata 1 segnalazione.');
      expect(avvisi()[0]!.classList.contains('tc-avviso--verde')).toBe(true);
    });

    it('esito: «Eliminate 40 segnalazioni.» al plurale (numero vero, non quello del dialogo)', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockResolvedValueOnce(40);
      caricaErroriApp.mockResolvedValueOnce([DUE_GRUPPI[0]]);
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(avvisi()).toHaveLength(1);
      expect(testo(avvisi()[0]!)).toBe('Eliminate 40 segnalazioni.');
      expect(avvisi()[0]!.getAttribute('role')).toBe('status');
    });

    it('esito 0: «Eliminate 0 segnalazioni.»', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockResolvedValueOnce(0);
      caricaErroriApp.mockResolvedValueOnce([DUE_GRUPPI[0]]);
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(testo(avvisi()[0]!)).toBe('Eliminate 0 segnalazioni.');
    });

    it('due eliminazioni di fila: un solo avviso, con il secondo numero', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockResolvedValueOnce(5).mockResolvedValueOnce(1);
      caricaErroriApp.mockResolvedValueOnce([DUE_GRUPPI[0]]).mockResolvedValueOnce([]);
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(testo(avvisi()[0]!)).toBe('Eliminate 5 segnalazioni.');
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(avvisi()).toHaveLength(1);
      expect(testo(avvisi()[0]!)).toBe('Eliminata 1 segnalazione.');
    });

    it('dopo la chiusura del dialogo il focus va al titolo della pagina', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockResolvedValueOnce(2);
      caricaErroriApp.mockResolvedValueOnce([DUE_GRUPPI[0]]);
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(dialogo()).toBeNull();
      expect(document.activeElement).toBe(app.querySelector('h1'));
    });

    it('«Annulla» non elimina né ricarica', async () => {
      caricaErroriApp.mockResolvedValue(DUE_GRUPPI);
      await mostraAdminErrori(app);
      caricaErroriApp.mockClear();
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-annulla]'));
      await attendi();
      expect(eliminaGruppoErrori).not.toHaveBeenCalled();
      expect(caricaErroriApp).not.toHaveBeenCalled();
      expect(dialogo()).toBeNull();
      expect(messaggi()).toEqual(['Nuovo', 'Vecchio']);
    });

    it('conferma: elimina una volta, rilegge e il gruppo sparisce', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockResolvedValue(2);
      caricaErroriApp.mockResolvedValueOnce([DUE_GRUPPI[0]]);
      clic(pulsanti()[0]);
      expect(eliminaGruppoErrori).not.toHaveBeenCalled();
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(eliminaGruppoErrori).toHaveBeenCalledTimes(1);
      expect(eliminaGruppoErrori).toHaveBeenCalledWith('Nuovo');
      expect(caricaErroriApp).toHaveBeenCalledTimes(2);
      expect(messaggi()).toEqual(['Vecchio']);
      expect(pulsanti()).toHaveLength(1);
      expect(dialogo()).toBeNull();
    });

    it('errore dell’eliminazione: nel dialogo ancora aperto, niente ricarica', async () => {
      caricaErroriApp.mockResolvedValue(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockRejectedValue(new ErroreModulo('Non consentito'));
      caricaErroriApp.mockClear();
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(testo(dialogo()!.querySelector('[role="alert"]')!)).toBe('Non consentito');
      expect(dialogo()!.hasAttribute('open')).toBe(true);
      expect(caricaErroriApp).not.toHaveBeenCalled();
      expect(messaggi()).toEqual(['Nuovo', 'Vecchio']);
    });

    it('ricarica fallita con sessione non valida: gestisciErroreCaricamento', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockResolvedValue(2);
      const errore = { code: 'PGRST301' };
      caricaErroriApp.mockRejectedValueOnce(errore);
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(gestisciErroreCaricamento).toHaveBeenCalledWith(app, 1, errore);
    });

    it('ricarica fallita con un errore qualsiasi: esito mostrato e gruppo tolto', async () => {
      caricaErroriApp.mockResolvedValueOnce(DUE_GRUPPI);
      await mostraAdminErrori(app);
      eliminaGruppoErrori.mockResolvedValue(1);
      caricaErroriApp.mockRejectedValueOnce(new Error('rete'));
      clic(pulsanti()[0]);
      clic(dialogo()!.querySelector('[data-conferma]'));
      await attendi();
      expect(gestisciErroreCaricamento).not.toHaveBeenCalled();
      expect(testo(app.querySelector('[role="status"]')!)).toBe('Eliminata 1 segnalazione.');
      expect(messaggi()).toEqual(['Vecchio']);
      expect(document.activeElement).toBe(app.querySelector('h1'));
    });
  });
});
