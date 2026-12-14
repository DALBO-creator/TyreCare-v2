// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { lavoraInOfficina } = vi.hoisted(() => ({ lavoraInOfficina: vi.fn() }));
vi.mock('../lib/profilo', () => ({ lavoraInOfficina }));
vi.mock('../lib/notifiche', () => ({
  avviaNotifiche: vi.fn(),
  notificheNonLette: () => 0,
  numeroBadge: (n: number) => String(n),
  testoNonLette: () => '',
}));

import { lunghezzaCorrispondenza, paginaApp, paginaAuth, voceAttiva } from './layout';

/** Disegna la pagina come se l'utente fosse su `percorso`. */
function disegna(percorso: string, inOfficina: boolean): void {
  lavoraInOfficina.mockReturnValue(inOfficina);
  history.replaceState(null, '', percorso);
  document.body.innerHTML = paginaApp('<p>Contenuto</p>');
}

const voci = () => [...document.querySelectorAll<HTMLAnchorElement>('.tc-bottomnav__voce')];
// l'etichetta è il testo della voce, senza il numero del badge delle notifiche
const etichetta = (a: Element) =>
  a.querySelector(':scope > span:last-child')?.firstChild?.textContent;
const testi = () => voci().map(etichetta);
const href = () => voci().map((a) => a.getAttribute('href'));
const attive = () => voci().filter((a) => a.getAttribute('aria-current') === 'page');
const attivaDi = (percorso: string, inOfficina = false): string | null | undefined => {
  disegna(percorso, inOfficina);
  expect(attive()).toHaveLength(1);
  return etichetta(attive()[0]!);
};

beforeEach(() => {
  lavoraInOfficina.mockReset();
});

describe('barra di navigazione', () => {
  it('per un cliente mostra le voci con «Officine» e i percorsi esatti', () => {
    disegna('/', false);
    expect(testi()).toEqual(['Home', 'Officine', 'Appuntamenti', 'Notifiche', 'Profilo']);
    expect(href()).toEqual(['/', '/officine', '/appuntamenti', '/notifiche', '/profilo']);
  });

  it('per chi lavora in officina mostra «Clienti» e niente «Officine»', () => {
    disegna('/', true);
    expect(testi()).toEqual(['Home', 'Clienti', 'Appuntamenti', 'Notifiche', 'Profilo']);
    expect(href()).toEqual(['/', '/clienti', '/appuntamenti', '/notifiche', '/profilo']);
    expect(testi()).not.toContain('Officine');
  });

  it('un cliente non vede «Clienti»', () => {
    disegna('/', false);
    expect(testi()).not.toContain('Clienti');
  });

  it('evidenzia la voce del percorso corrente (una sola)', () => {
    expect(attivaDi('/')).toBe('Home');
    expect(attivaDi('/officine')).toBe('Officine');
    expect(attivaDi('/appuntamenti')).toBe('Appuntamenti');
    expect(attivaDi('/notifiche')).toBe('Notifiche');
    expect(attivaDi('/profilo')).toBe('Profilo');
    expect(attivaDi('/clienti', true)).toBe('Clienti');
  });

  it('evidenzia la voce anche per i percorsi «anche»', () => {
    expect(attivaDi('/prenota')).toBe('Officine');
    expect(attivaDi('/officina')).toBe('Officine');
    expect(attivaDi('/garage')).toBe('Home');
    expect(attivaDi('/servizi')).toBe('Appuntamenti');
    expect(attivaDi('/cliente', true)).toBe('Clienti');
    expect(attivaDi('/officina/orari', true)).toBe('Profilo');
  });

  it('evidenzia la voce anche nelle sottopagine', () => {
    expect(attivaDi('/profilo/password')).toBe('Profilo');
    expect(attivaDi('/officine/qualcosa')).toBe('Officine');
  });

  it('su un percorso coperto da due voci vince la più specifica', () => {
    disegna('/officina/orari', false);
    expect(attive().map(etichetta)).toEqual(['Profilo']);
    disegna('/officina', false);
    expect(attive().map(etichetta)).toEqual(['Officine']);
  });

  it('lunghezzaCorrispondenza e voceAttiva: -1 senza corrispondenza, a parità la prima', () => {
    const a = { percorso: '/x', anche: ['/y'] };
    const b = { percorso: '/z', anche: ['/y'] };
    expect(lunghezzaCorrispondenza(a, '/altro')).toBe(-1);
    expect(lunghezzaCorrispondenza(a, '/x/uno')).toBe(2);
    expect(voceAttiva([a, b], '/y')).toBe(a);
    expect(voceAttiva([a, b], '/nulla')).toBeUndefined();
  });

  it('non confonde percorsi che iniziano con lo stesso testo', () => {
    disegna('/profiloaltro', false);
    expect(attive()).toHaveLength(0);
  });

  it('ha il link «Salta al contenuto» verso il contenuto principale', () => {
    disegna('/', false);
    const salta = document.querySelector<HTMLAnchorElement>('.tc-salta')!;
    expect(salta.textContent).toBe('Salta al contenuto');
    expect(salta.getAttribute('href')).toBe('#tc-principale');
    const principale = document.getElementById('tc-principale')!;
    expect(principale.tagName).toBe('MAIN');
    expect(principale.textContent).toContain('Contenuto');
  });
});

describe('paginaAuth', () => {
  const disegnaAuth = (p: Parameters<typeof paginaAuth>[0]): void => {
    document.body.innerHTML = paginaAuth(p);
  };
  const base = { titolo: 'Accedi', corpo: '<p>Corpo</p>' };

  it('mostra il titolo in un h1 focalizzabile da codice (tabindex -1)', () => {
    disegnaAuth(base);
    const h1 = document.querySelector('h1.tc-auth__titolo')!;
    expect(h1.textContent).toBe('Accedi');
    expect(h1.getAttribute('tabindex')).toBe('-1');
  });

  it("esegue l'escape del titolo: non diventa HTML", () => {
    disegnaAuth({ ...base, titolo: '<b>&"' });
    const h1 = document.querySelector('h1.tc-auth__titolo')!;
    expect(h1.textContent).toBe('<b>&"');
    expect(document.querySelector('h1 b')).toBeNull();
  });

  it('mostra il sottotitolo con escape', () => {
    disegnaAuth({ ...base, sottotitolo: '<b>&"' });
    const p = document.querySelector('p.tc-auth__sottotitolo')!;
    expect(p.textContent).toBe('<b>&"');
    expect(document.querySelector('.tc-auth__sottotitolo b')).toBeNull();
  });

  it('senza sottotitolo non disegna il paragrafo', () => {
    disegnaAuth(base);
    expect(document.querySelector('p.tc-auth__sottotitolo')).toBeNull();
  });

  it('un sottotitolo vuoto equivale ad assente', () => {
    disegnaAuth({ ...base, sottotitolo: '' });
    expect(document.querySelector('p.tc-auth__sottotitolo')).toBeNull();
  });

  it('senza piede non disegna il paragrafo', () => {
    disegnaAuth(base);
    expect(document.querySelector('p.tc-auth__piede')).toBeNull();
  });

  it('inserisce il corpo come HTML dentro il contenuto', () => {
    disegnaAuth({ ...base, corpo: '<form id="modulo-prova"><input name="email"></form>' });
    expect(
      document.querySelector('.tc-auth__contenuto #modulo-prova input[name="email"]'),
    ).not.toBeNull();
  });

  it('inserisce il piede come HTML: un link resta un link', () => {
    disegnaAuth({
      ...base,
      piede: 'Non hai un account? <a href="/registrati">Registrati</a>',
    });
    const a = document.querySelector('p.tc-auth__piede a')!;
    expect(a.getAttribute('href')).toBe('/registrati');
    expect(a.textContent).toBe('Registrati');
  });

  it('il marchio rimanda alla home e ha un nome accessibile', () => {
    disegnaAuth(base);
    const a = document.querySelector('a.tc-auth__marchio')!;
    expect(a.getAttribute('href')).toBe('/');
    expect(a.getAttribute('aria-label')).toBe('TyreCare, home');
  });
});
