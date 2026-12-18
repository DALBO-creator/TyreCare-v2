import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const testo = readFileSync(new URL('../public/sw-push.js', import.meta.url), 'utf-8');

const ORIGIN = 'https://app.test';

type Evento = Record<string, unknown>;
type Gestore = (evento: Evento) => void;
type Finestra = {
  url: string;
  navigate: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
};

/** Esegue sw-push.js con finti nuovi: restituisce i gestori registrati e i finti. */
function carica() {
  const gestori: Record<string, Gestore> = {};
  const self = {
    addEventListener: (tipo: string, fn: Gestore) => (gestori[tipo] = fn),
    registration: { showNotification: vi.fn().mockResolvedValue(undefined) },
    location: { origin: ORIGIN },
  };
  const clients = { matchAll: vi.fn(), openWindow: vi.fn().mockResolvedValue(null) };
  new Function('self', 'clients', 'URL', testo)(self, clients, URL);
  const lancia = async (tipo: string, evento: Evento & { waitUntil: ReturnType<typeof vi.fn> }) => {
    const gestore = gestori[tipo];
    if (!gestore) throw new Error(`gestore ${tipo} non registrato`);
    gestore(evento);
    expect(evento.waitUntil).toHaveBeenCalledTimes(1);
    const promessa = evento.waitUntil.mock.calls[0]?.[0];
    expect(promessa).toBeInstanceOf(Promise);
    await promessa;
  };
  return { lancia, self, clients };
}

/** Lancia il gestore `push` e attende la promessa passata a `waitUntil`. */
async function push(data: unknown) {
  const ctx = carica();
  const evento = { data, waitUntil: vi.fn() };
  await ctx.lancia('push', evento);
  // waitUntil riceve proprio la promessa di showNotification
  expect(evento.waitUntil.mock.calls[0]?.[0]).toBe(
    ctx.self.registration.showNotification.mock.results[0]?.value,
  );
  return ctx;
}

const opzioni = (body: string, tag: string | undefined, link: string) => ({
  body,
  icon: '/pwa-192x192.png',
  badge: '/pwa-64x64.png',
  lang: 'it',
  tag,
  data: { link },
});

describe('sw-push.js: evento push', () => {
  it('mostra la notifica con titolo, testo, link e id del JSON', async () => {
    const dati = {
      titolo: 'Promemoria',
      testo: 'Domani alle 9',
      link: '/appuntamento?id=1',
      id: 'a1',
    };
    const { self } = await push({ json: () => dati, text: () => '' });
    expect(self.registration.showNotification).toHaveBeenCalledTimes(1);
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      'Promemoria',
      opzioni('Domani alle 9', 'a1', '/appuntamento?id=1'),
    );
  });

  it('senza dati usa i valori predefiniti', async () => {
    const { self } = await push(null);
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      'TyreCare',
      opzioni('', undefined, '/notifiche'),
    );
  });

  it('con testo non JSON lo mostra come corpo', async () => {
    const { self } = await push({
      json: () => {
        throw new SyntaxError('x');
      },
      text: () => 'Ciao',
    });
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      'TyreCare',
      opzioni('Ciao', undefined, '/notifiche'),
    );
  });
});

describe('sw-push.js: tocco sulla notifica', () => {
  async function tocca(finestre: Finestra[], data: unknown = { link: '/appuntamento?id=1' }) {
    const ctx = carica();
    ctx.clients.matchAll.mockResolvedValue(finestre);
    const evento = { notification: { close: vi.fn(), data }, waitUntil: vi.fn() };
    await ctx.lancia('notificationclick', evento);
    return { ...ctx, evento };
  }
  const finestra = (url: string, navigata: unknown = null): Finestra => ({
    url,
    navigate: vi.fn().mockResolvedValue(navigata),
    focus: vi.fn(),
  });

  it("con una finestra dell'app aperta la porta alla pagina e la mette in primo piano", async () => {
    const navigata = { focus: vi.fn() };
    const aperta = finestra(`${ORIGIN}/home`, navigata);
    const { clients, evento } = await tocca([aperta]);
    expect(clients.matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true });
    expect(aperta.navigate).toHaveBeenCalledWith(`${ORIGIN}/appuntamento?id=1`);
    expect(navigata.focus).toHaveBeenCalledTimes(1);
    expect(aperta.focus).not.toHaveBeenCalled();
    expect(clients.openWindow).not.toHaveBeenCalled();
    expect(evento.notification.close).toHaveBeenCalledTimes(1);
  });

  it('se navigate risolve null mette in primo piano la finestra aperta', async () => {
    const aperta = finestra(`${ORIGIN}/home`, null);
    const { clients } = await tocca([aperta]);
    expect(aperta.focus).toHaveBeenCalledTimes(1);
    expect(clients.openWindow).not.toHaveBeenCalled();
  });

  it('senza finestre apre una nuova finestra con URL completo', async () => {
    const { clients, evento } = await tocca([]);
    expect(clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/appuntamento?id=1`);
    expect(evento.notification.close).toHaveBeenCalledTimes(1);
  });

  it("con finestre solo di un'altra origine apre una nuova finestra", async () => {
    const altra = finestra('https://altro.test/');
    const { clients, evento } = await tocca([altra]);
    expect(altra.navigate).not.toHaveBeenCalled();
    expect(clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/appuntamento?id=1`);
    expect(evento.notification.close).toHaveBeenCalledTimes(1);
  });

  it.each(['/\\esempio.com', '//esempio.com', 'https://esempio.com/x'])(
    'un link verso un altro sito (%s) apre /notifiche',
    async (link) => {
      const { clients } = await tocca([], { link });
      expect(clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/notifiche`);
    },
  );

  it('senza link nei dati va a /notifiche', async () => {
    const { clients } = await tocca([], {});
    expect(clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/notifiche`);
  });

  it('senza dati sulla notifica va a /notifiche', async () => {
    const { clients } = await tocca([], null);
    expect(clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/notifiche`);
  });
});
