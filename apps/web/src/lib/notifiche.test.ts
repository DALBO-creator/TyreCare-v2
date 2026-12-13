// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroreModulo } from './errori';

const mock = vi.hoisted(() => ({
  utente: { id: 'u1' } as { id: string } | null,
  risposta: { data: { email_notifiche: false }, error: null } as {
    data: unknown;
    count?: number | null;
    error: { code?: string; message: string } | null;
  },
  update: [] as unknown[],
  eq: [] as unknown[][],
  single: 0,
  chiamate: [] as unknown[][],
  sessione: null as { user: { id: string } } | null,
  from: [] as unknown[],
  select: [] as unknown[][],
  order: [] as unknown[][],
  limit: [] as unknown[],
  is: [] as unknown[][],
}));
vi.mock('./auth', () => ({
  messaggioErrore: (e: { message: string }) => e.message,
  sessioneCorrente: () => mock.sessione,
}));
vi.mock('./supabase', () => ({
  getSupabase: () => {
    const q: Record<string, unknown> = {};
    q.select = (...args: unknown[]) => (mock.select.push(args), q);
    q.order = (...args: unknown[]) => (mock.order.push(args), q);
    q.limit = (n: unknown) => (mock.limit.push(n), q);
    q.is = (...args: unknown[]) => (mock.is.push(args), q);
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
      Promise.resolve(mock.risposta).then(ok, ko);
    q.update = (dati: unknown) => (mock.update.push(dati), q);
    q.eq = (...args: unknown[]) => (mock.eq.push(args), q);
    q.single = async () => (mock.single++, mock.risposta);
    return {
      from: (tabella: unknown) => (mock.from.push(tabella), q),
      channel: () => ({
        on() {
          return this;
        },
        subscribe() {
          return this;
        },
      }),
      removeChannel: () => undefined,
      auth: { getUser: async () => ({ data: { user: mock.utente }, error: null }) },
    };
  },
}));

import {
  aggiornaContatore,
  avviaNotifiche,
  caricaNotifiche,
  fermaNotifiche,
  leggiEmailNotifiche,
  numeroBadge,
  salvaEmailNotifiche,
  segnaLette,
  tempoTrascorso,
  testoNonLette,
} from './notifiche';

describe('email di riserva', () => {
  beforeEach(() => {
    mock.utente = { id: 'u1' };
    mock.risposta = { data: { email_notifiche: false }, error: null };
    mock.update = [];
    mock.eq = [];
    mock.single = 0;
  });

  it('legge il valore del proprio profilo', async () => {
    await expect(leggiEmailNotifiche()).resolves.toBe(false);
    expect(mock.eq).toEqual([['id', 'u1']]);
  });

  it('salva passando solo email_notifiche, sul proprio profilo', async () => {
    await salvaEmailNotifiche(false);
    expect(mock.update).toEqual([{ email_notifiche: false }]);
    expect(mock.eq).toEqual([['id', 'u1']]);
    expect(mock.single).toBe(1);
  });

  it('riga assente (PGRST116) → ErroreModulo', async () => {
    mock.risposta = { data: null, error: { code: 'PGRST116', message: '0 rows' } };
    await expect(salvaEmailNotifiche(true)).rejects.toBeInstanceOf(ErroreModulo);
  });

  it('altri errori → Error semplice, non ErroreModulo', async () => {
    mock.risposta = { data: null, error: { code: '500', message: 'boom' } };
    const errore = await salvaEmailNotifiche(true).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(Error);
    expect(errore).not.toBeInstanceOf(ErroreModulo);
  });

  it('senza utente non scrive', async () => {
    mock.utente = null;
    await expect(salvaEmailNotifiche(true)).rejects.toThrow('Nessun utente');
    expect(mock.update).toEqual([]);
  });
});

describe('tempoTrascorso', () => {
  // Mercoledì 14 ottobre 2026, 15:30 in Italia (ora legale, UTC+2)
  const adesso = new Date('2026-10-14T13:30:00Z');

  it('meno di un minuto → "Adesso"', () => {
    expect(tempoTrascorso('2026-10-14T13:29:30Z', adesso)).toBe('Adesso');
  });

  it('minuti e ore dello stesso giorno', () => {
    expect(tempoTrascorso('2026-10-14T13:25:00Z', adesso)).toBe('5 min fa');
    expect(tempoTrascorso('2026-10-14T12:20:00Z', adesso)).toBe("Un'ora fa");
    expect(tempoTrascorso('2026-10-13T22:30:00Z', adesso)).toBe('15 ore fa'); // 00:30 italiane
  });

  it('il giorno prima in Italia → "Ieri", anche se in UTC è lo stesso giorno', () => {
    expect(tempoTrascorso('2026-10-13T21:59:00Z', adesso)).toBe('Ieri'); // 23:59 del 13
  });

  it('più vecchie → giorno e mese', () => {
    expect(tempoTrascorso('2026-10-02T08:00:00Z', adesso)).toBe('2 ott');
  });
});

describe('contatore', () => {
  it('testo per il lettore di schermo, singolare e plurale', () => {
    expect(testoNonLette(1)).toBe('1 notifica da leggere');
    expect(testoNonLette(4)).toBe('4 notifiche da leggere');
  });

  it('oltre 9 il badge mostra "9+"', () => {
    expect(numeroBadge(9)).toBe('9');
    expect(numeroBadge(12)).toBe('9+');
  });
});

function azzeraRegistrazioni(): void {
  mock.risposta = { data: null, error: null };
  mock.update = [];
  mock.eq = [];
  mock.from = [];
  mock.select = [];
  mock.order = [];
  mock.limit = [];
  mock.is = [];
}

describe('caricaNotifiche', () => {
  beforeEach(azzeraRegistrazioni);

  it('legge le ultime 50, dalla più recente, dalla tabella notifiche', async () => {
    const righe = [{ id: 'n1' }, { id: 'n2' }];
    mock.risposta = { data: righe, error: null };
    await expect(caricaNotifiche()).resolves.toBe(righe);
    expect(mock.from).toEqual(['notifiche']);
    expect(mock.select).toEqual([['*']]);
    expect(mock.order).toEqual([['created_at', { ascending: false }]]);
    expect(mock.limit).toEqual([50]);
  });

  it('errore → rilancia lo stesso oggetto', async () => {
    const errore = { code: '500', message: 'boom' };
    mock.risposta = { data: null, error: errore };
    await expect(caricaNotifiche()).rejects.toBe(errore);
  });
});

describe('segnaLette', () => {
  beforeEach(() => {
    azzeraRegistrazioni();
    mock.sessione = null;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T10:20:30.000Z'));
  });
  afterEach(() => {
    fermaNotifiche();
    vi.useRealTimers();
  });

  it('senza filtro: tutte le non lette, nessun eq', async () => {
    await segnaLette();
    expect(mock.from).toEqual(['notifiche']);
    expect(mock.update).toEqual([{ letta_il: '2026-12-10T10:20:30.000Z' }]);
    expect(mock.is).toEqual([['letta_il', null]]);
    expect(mock.eq).toEqual([]);
  });

  it('filtro prenotazione → un solo eq su prenotazione_id', async () => {
    await segnaLette({ prenotazione: 'p1' });
    expect(mock.is).toEqual([['letta_il', null]]);
    expect(mock.eq).toEqual([['prenotazione_id', 'p1']]);
  });

  it('filtro controllo → un solo eq sulla chiave ESITO_CONTROLLO', async () => {
    await segnaLette({ controllo: 'c1' });
    expect(mock.is).toEqual([['letta_il', null]]);
    expect(mock.eq).toEqual([['chiave', 'ESITO_CONTROLLO:c1']]);
  });

  it('errore → rilancia lo stesso oggetto e non rilegge il contatore', async () => {
    mock.sessione = { user: { id: 'u1' } };
    avviaNotifiche();
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
    azzeraRegistrazioni();
    const errore = { message: 'boom' };
    mock.risposta = { data: null, error: errore };
    await expect(segnaLette()).rejects.toBe(errore);
    expect(mock.select).toEqual([]);
  });

  it("riuscito → rilegge il contatore dopo l'update", async () => {
    mock.sessione = { user: { id: 'u1' } };
    avviaNotifiche();
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
    azzeraRegistrazioni();
    await segnaLette();
    expect(mock.update).toHaveLength(1);
    expect(mock.select).toEqual([['id', { count: 'exact', head: true }]]);
  });
});

describe('aggiornaContatore', () => {
  const badge = (): HTMLElement => document.querySelector<HTMLElement>('[data-notifiche-badge]')!;
  const testo = (): HTMLElement => document.querySelector<HTMLElement>('[data-notifiche-testo]')!;
  const annuncio = (): HTMLElement =>
    document.querySelector<HTMLElement>('[data-notifiche-annuncio]')!;

  beforeEach(() => {
    azzeraRegistrazioni();
    mock.sessione = null;
    document.body.innerHTML =
      '<span data-notifiche-badge hidden></span><span data-notifiche-testo></span><span data-notifiche-annuncio></span>';
  });
  afterEach(() => {
    fermaNotifiche();
    document.body.innerHTML = '';
  });

  // La prima lettura parte da avviaNotifiche (void aggiornaContatore): si attende che il badge
  // mostri il valore, poi le letture successive si attendono direttamente con await.
  async function avviaCon(count: number): Promise<void> {
    mock.risposta = { data: null, count, error: null };
    mock.sessione = { user: { id: 'u1' } };
    avviaNotifiche();
    await vi.waitFor(() => expect(badge().textContent).toBe(String(count)));
  }

  it('senza utente avviato non interroga il database', async () => {
    fermaNotifiche();
    mock.from = [];
    await aggiornaContatore();
    expect(mock.from).toEqual([]);
  });

  it('con utente conta le notifiche non lette senza scaricarle', async () => {
    await avviaCon(3);
    expect(mock.from).toEqual(['notifiche']);
    expect(mock.select).toEqual([['id', { count: 'exact', head: true }]]);
    expect(mock.is).toEqual([['letta_il', null]]);
  });

  it('3 non lette → badge visibile, testo e annuncio per esteso', async () => {
    await avviaCon(3);
    expect(badge().hidden).toBe(false);
    expect(badge().textContent).toBe('3');
    expect(testo().textContent).toBe(', 3 notifiche da leggere');
    expect(annuncio().textContent).toBe('Nuova notifica: 3 notifiche da leggere');
  });

  it('stesso numero di prima → annuncio non riscritto', async () => {
    await avviaCon(3);
    annuncio().textContent = '';
    mock.risposta = { data: null, count: 3, error: null };
    await aggiornaContatore();
    expect(badge().textContent).toBe('3');
    expect(annuncio().textContent).toBe('');
  });

  it('oltre 9 → badge "9+" e annuncio con il numero vero', async () => {
    await avviaCon(3);
    mock.risposta = { data: null, count: 12, error: null };
    await aggiornaContatore();
    expect(badge().textContent).toBe('9+');
    expect(testo().textContent).toBe(', 12 notifiche da leggere');
    expect(annuncio().textContent).toBe('Nuova notifica: 12 notifiche da leggere');
  });

  it('0 → badge nascosto e testo vuoto', async () => {
    await avviaCon(3);
    mock.risposta = { data: null, count: 0, error: null };
    await aggiornaContatore();
    expect(badge().hidden).toBe(true);
    expect(testo().textContent).toBe('');
  });

  it("count null o errore → resta l'ultimo valore", async () => {
    await avviaCon(3);
    mock.risposta = { data: null, count: null, error: null };
    await aggiornaContatore();
    mock.risposta = { data: null, count: 5, error: { message: 'x' } };
    await aggiornaContatore();
    expect(badge().hidden).toBe(false);
    expect(badge().textContent).toBe('3');
    expect(testo().textContent).toBe(', 3 notifiche da leggere');
  });
});
