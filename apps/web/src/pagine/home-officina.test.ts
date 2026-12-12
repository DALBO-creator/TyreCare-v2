// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatiUtente } from '../lib/profilo';

vi.mock('../ui/layout', () => ({
  paginaApp: (corpo: string) => corpo,
  caricamento: () => '',
}));
vi.mock('../ui/icone', () => ({ icona: () => '<svg></svg>' }));
vi.mock('../lib/officina', () => ({
  caricaVeicoli: vi.fn().mockResolvedValue([]),
  eTitolare: () => false,
  officinaAttiva: (o: unknown[]) => o[0],
  scegliOfficina: vi.fn(),
}));
vi.mock('../lib/prenotazioni', () => ({
  contaRichiesteDaConfermare: vi.fn().mockResolvedValue(0),
  contaRichiesteScadute: vi.fn().mockResolvedValue(0),
}));
vi.mock('../lib/dati-officina', () => ({ officinaOffreStrada: vi.fn().mockResolvedValue(false) }));
vi.mock('../lib/strada-conta', () => ({
  contaRichiesteStradaVicine: vi.fn().mockResolvedValue(0),
}));
vi.mock('../lib/primi-passi', () => ({
  leggiStatoPrimiPassi: vi.fn(),
  nascondi: vi.fn(),
  nascosta: () => true,
  passiPrimiPassi: vi.fn(),
}));
vi.mock('../lib/router', () => ({
  ancoraAttuale: () => true,
  mostraPagina: vi.fn(),
  visualizzazioneCorrente: () => 1,
}));
vi.mock('../lib/auth', () => ({ messaggioErrore: () => 'Errore', esci: vi.fn() }));
vi.mock('../lib/supabase', () => ({ getSupabase: () => ({}), chiaveSessione: () => 'chiave' }));

import { contaRichiesteDaConfermare, contaRichiesteScadute } from '../lib/prenotazioni';
import { mostraHomeOfficina, titoloVisibile } from './home-officina';

const dati = {
  email: 'titolare@esempio.it',
  profilo: { id: 'u1', nome: 'Mario', cognome: 'Rossi', ruolo: 'OFFICINA' },
  officine: [
    {
      ruolo: 'TITOLARE',
      officina: { id: 'o1', ragione_sociale: 'Gomme Rossi', stato_affiliazione: 'ATTIVA' },
    },
  ],
} as unknown as DatiUtente;

const monta = async (veicoliGarage?: number) => {
  document.body.innerHTML = '<div id="app"></div>';
  await mostraHomeOfficina(document.getElementById('app')!, 1, dati, veicoliGarage);
};
const link = () => document.querySelector<HTMLAnchorElement>('a[href="/garage"]');

describe('link al garage nella home dell’officina', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/');
  });

  it('senza veicoli nel garage non c’è il link', async () => {
    await monta(0);
    expect(document.querySelector('h1')).not.toBeNull();
    expect(link()).toBeNull();
  });

  it('senza il parametro non c’è il link', async () => {
    await monta();
    expect(link()).toBeNull();
  });

  it('con un veicolo il testo è al singolare', async () => {
    await monta(1);
    expect(link()?.textContent).toBe('Il tuo garage · 1 veicolo');
  });

  it('con più veicoli il testo è al plurale', async () => {
    await monta(3);
    expect(link()?.textContent).toBe('Il tuo garage · 3 veicoli');
  });
});

describe('avviso delle richieste scadute nella home dell’officina', () => {
  const avviso = () =>
    Array.from(document.querySelectorAll<HTMLAnchorElement>('a.tc-avviso--link')).find((a) =>
      a.textContent?.includes('senza risposta'),
    );
  const testo = () => avviso()?.textContent?.replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    history.replaceState(null, '', '/');
    vi.mocked(contaRichiesteScadute).mockResolvedValue(0);
  });

  it('senza richieste scadute non c’è l’avviso (a titolo disegnato)', async () => {
    vi.mocked(contaRichiesteScadute).mockResolvedValue(0);
    await monta();
    expect(document.querySelector('h1')?.textContent?.trim()).toBe('Ciao, Mario');
    expect(avviso()).toBeUndefined();
  });

  it('con una richiesta scaduta il testo è al singolare e porta agli appuntamenti', async () => {
    vi.mocked(contaRichiesteScadute).mockResolvedValue(1);
    await monta();
    expect(testo()).toBe('1 richiesta scaduta senza risposta');
    expect(avviso()?.getAttribute('href')).toBe('/appuntamenti');
    expect(avviso()?.querySelector('strong')?.textContent).toBe('1 richiesta scaduta');
  });

  it('con tre richieste scadute il testo è al plurale', async () => {
    vi.mocked(contaRichiesteScadute).mockResolvedValue(3);
    await monta();
    expect(testo()).toBe('3 richieste scadute senza risposta');
    expect(avviso()?.getAttribute('href')).toBe('/appuntamenti');
    expect(avviso()?.querySelector('strong')?.textContent).toBe('3 richieste scadute');
  });

  it('se il conteggio rifiuta la home si disegna lo stesso, senza avviso', async () => {
    vi.mocked(contaRichiesteScadute).mockRejectedValue(new Error('rete'));
    await monta();
    expect(document.querySelector('h1')?.textContent?.trim()).toBe('Ciao, Mario');
    expect(avviso()).toBeUndefined();
  });

  it('i due conteggi ricevono lo stesso oggi, una data YYYY-MM-DD', async () => {
    vi.mocked(contaRichiesteDaConfermare).mockClear();
    vi.mocked(contaRichiesteScadute).mockClear();
    await monta();
    expect(contaRichiesteDaConfermare).toHaveBeenCalledTimes(1);
    expect(contaRichiesteScadute).toHaveBeenCalledTimes(1);
    const daConfermare = vi.mocked(contaRichiesteDaConfermare).mock.calls[0]?.[1];
    const scadute = vi.mocked(contaRichiesteScadute).mock.calls[0]?.[1];
    expect(daConfermare).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(scadute).toBe(daConfermare);
  });
});

describe('titoloVisibile', () => {
  it('è visibile se sta tutto dentro la finestra', () => {
    expect(titoloVisibile({ top: 10, bottom: 80 }, 600)).toBe(true);
  });
  it('non è visibile se il bordo alto è sopra la finestra', () => {
    expect(titoloVisibile({ top: -5, bottom: 60 }, 600)).toBe(false);
  });
  it('non è visibile se il bordo basso è sotto la finestra', () => {
    expect(titoloVisibile({ top: 560, bottom: 640 }, 600)).toBe(false);
  });
});
