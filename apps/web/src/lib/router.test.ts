import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  avviaRouter,
  collegaRicarica,
  destinazioneDopoAccesso,
  paginaPrecedente,
  riquadroPaginaNonDisponibile,
  rottaCorrente,
  vaiA,
  type Rotta,
} from './router';

describe('riquadroPaginaNonDisponibile', () => {
  it('contiene il testo e il link Riprova', () => {
    const html = riquadroPaginaNonDisponibile('/clienti');
    expect(html).toContain('Pagina non disponibile');
    expect(html).toContain('controlla la connessione e riprova');
    expect(html).toContain('href="/clienti">Riprova</a>');
  });

  it("esegue l'escape dell'URL", () => {
    const html = riquadroPaginaNonDisponibile('/x?a="<b>&c');
    expect(html).toContain('href="/x?a=&quot;&lt;b&gt;&amp;c"');
    expect(html).not.toContain('<b>');
  });
});

describe('riquadroPaginaNonDisponibile: ricarica e home', () => {
  it('ha il link alla home', () => {
    expect(riquadroPaginaNonDisponibile('/x')).toMatch(/href="\/">Torna alla home<\/a>/);
  });

  it("ha il pulsante Ricarica l'app", () => {
    const html = riquadroPaginaNonDisponibile('/x');
    expect(html).toMatch(/<button type="button"[^>]*data-ricarica[^>]*>Ricarica l'app<\/button>/);
  });

  it("esegue l'escape di un URL con virgolette e tag", () => {
    const html = riquadroPaginaNonDisponibile('/x?a=<b>&c="d"');
    expect(html).toContain('href="/x?a=&lt;b&gt;&amp;c=&quot;d&quot;">Riprova</a>');
  });

  it('il clic sul pulsante chiama ricarica una volta', () => {
    let gestore: () => void = () => undefined;
    const pulsante = { addEventListener: (_t: string, f: () => void) => (gestore = f) };
    const el = {
      querySelector: (s: string) => (s === '[data-ricarica]' ? pulsante : null),
    } as unknown as HTMLElement;
    const ricarica = vi.fn();
    collegaRicarica(el, ricarica);
    expect(ricarica).not.toHaveBeenCalled();
    gestore();
    expect(ricarica).toHaveBeenCalledTimes(1);
  });
});

describe('mostraPagina con rotta che fallisce', () => {
  const app = { innerHTML: 'vecchia', querySelector: () => null } as unknown as HTMLElement;
  let percorso = '/rotta';

  beforeEach(() => {
    percorso = '/rotta';
    app.innerHTML = 'vecchia';
    vi.stubGlobal('location', {
      get pathname() {
        return percorso.split('?')[0];
      },
      get search() {
        return percorso.includes('?') ? '?' + percorso.split('?')[1] : '';
      },
      origin: 'http://x',
    });
    vi.stubGlobal('history', {
      pushState: (_a: unknown, _b: string, u: string) => (percorso = u),
      replaceState: (_a: unknown, _b: string, u: string) => (percorso = u),
    });
    vi.stubGlobal('document', { title: '', addEventListener: vi.fn() });
    vi.stubGlobal('window', { scrollTo: vi.fn(), addEventListener: vi.fn() });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const rotta = (p: string, mostra: Rotta['mostra']): Rotta => ({
    percorso: p,
    accesso: 'pubblica',
    titolo: p,
    mostra,
  });

  it('mostra il riquadro se la rotta lancia', async () => {
    const altra = rotta('/altra', (a) => void (a.innerHTML = 'altra'));
    const rotte = [rotta('/rotta', () => Promise.reject(new Error('rete'))), altra];
    await avviaRouter(app, { rotte, nonTrovata: altra, autenticato: () => false });
    expect(app.innerHTML).toContain('Pagina non disponibile');
    expect(app.innerHTML).toContain('href="/rotta"');
    expect(console.error).toHaveBeenCalled();
  });

  it("non mostra il riquadro se un'altra navigazione è già partita", async () => {
    let rifiuta: (e: Error) => void = () => undefined;
    const altra = rotta('/altra', (a) => void (a.innerHTML = 'altra'));
    const rotte = [rotta('/rotta', () => new Promise<void>((_, rj) => (rifiuta = rj))), altra];
    const avvio = avviaRouter(app, { rotte, nonTrovata: altra, autenticato: () => false });
    vaiA('/altra');
    rifiuta(new Error('tardi'));
    await avvio;
    await Promise.resolve();
    expect(app.innerHTML).toBe('altra');
  });
});

describe('vaiA, paginaPrecedente e rottaCorrente', () => {
  const app = { innerHTML: 'vecchia', querySelector: () => null } as unknown as HTMLElement;
  let percorso = '/a';
  let pushState = vi.fn();
  let replaceState = vi.fn();

  beforeEach(() => {
    percorso = '/a';
    app.innerHTML = 'vecchia';
    pushState = vi.fn((_a: unknown, _b: string, u: string) => (percorso = u));
    replaceState = vi.fn((_a: unknown, _b: string, u: string) => (percorso = u));
    vi.stubGlobal('location', {
      get pathname() {
        return percorso.split('?')[0];
      },
      get search() {
        return percorso.includes('?') ? '?' + percorso.split('?')[1] : '';
      },
      origin: 'http://x',
    });
    vi.stubGlobal('history', { pushState, replaceState });
    vi.stubGlobal('document', { title: '', addEventListener: vi.fn() });
    vi.stubGlobal('window', { scrollTo: vi.fn(), addEventListener: vi.fn() });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const rotta = (p: string): Rotta => ({
    percorso: p,
    accesso: 'pubblica',
    titolo: p,
    mostra: (a) => void (a.innerHTML = 'pagina ' + p),
  });

  it('vaiA registra la pagina precedente; con sostituisci non la cambia', async () => {
    const rotte = [rotta('/a'), rotta('/b')];
    const nonTrovata = rotta('/404');
    await avviaRouter(app, { rotte, nonTrovata, autenticato: () => false });

    vaiA('/b');
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(pushState).toHaveBeenCalledWith(null, '', '/b');
    expect(paginaPrecedente()).toBe('/a');
    await vi.waitFor(() => expect(app.innerHTML).toBe('pagina /b'));

    vaiA('/c', { sostituisci: true });
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/c');
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(paginaPrecedente()).toBe('/a');
    await vi.waitFor(() => expect(app.innerHTML).toBe('pagina /404'));
  });

  it('rottaCorrente restituisce la rotta del percorso o nonTrovata', async () => {
    const rotte = [rotta('/a'), rotta('/b')];
    const nonTrovata = rotta('/404');
    await avviaRouter(app, { rotte, nonTrovata, autenticato: () => false });

    vaiA('/b');
    await vi.waitFor(() => expect(app.innerHTML).toBe('pagina /b'));
    expect(rottaCorrente()).toBe(rotte[1]);

    vaiA('/c', { sostituisci: true });
    await vi.waitFor(() => expect(app.innerHTML).toBe('pagina /404'));
    expect(rottaCorrente()).toBe(nonTrovata);
  });
});

describe('destinazioneDopoAccesso', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each<[string, string | null, string]>([
    ['percorso interno', '/garage', '/garage'],
    ['percorso con query', '/invito?codice=abc', '/invito?codice=abc'],
    ['registrazione officina', '/officina/registra', '/officina/registra'],
    ['senza dopo', null, '/'],
    ['senza barra iniziale', 'garage', '/'],
    ['doppia barra', '//altro.it', '/'],
    ['indirizzo assoluto', 'https://altro.it/x', '/'],
    ['barra rovesciata', '/\\altro.it', '/'],
    ['tabulazione dopo la barra', '/\t/altro.it', '/'],
    ['barra rovesciata con percorso', '/\\altro.it/rubato', '/'],
    ['tabulazione con percorso', '/\t/altro.it/rubato', '/'],
  ])('%s', (_nome, v, atteso) => {
    vi.stubGlobal('location', {
      search: v === null ? '' : '?dopo=' + encodeURIComponent(v),
      origin: 'http://x',
    });
    expect(destinazioneDopoAccesso()).toBe(atteso);
  });
});
