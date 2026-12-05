// @vitest-environment happy-dom
import type { Posizione, Stagione } from '@tyrecare/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { Misura } from '../lib/officina';
import { avvisoPneumatici } from './avviso-pneumatici';

const misura = (
  posizione: Posizione,
  mm: number,
  stagione: Stagione = 'ESTIVO',
  id = `p-${posizione}`,
): Misura => ({
  battistrada_mm: mm,
  pressione_bar: null,
  usura: null,
  danni: '',
  pneumatico: { id, posizione, stagione },
});

const disegna = (...args: Parameters<typeof avvisoPneumatici>): void => {
  document.body.innerHTML = avvisoPneumatici(...args);
};
const testoAvviso = (): string =>
  document.querySelector('.tc-avviso p')!.textContent!.replace(/\s+/g, ' ').trim();

afterEach(() => {
  document.body.innerHTML = '';
});

describe('avvisoPneumatici', () => {
  it('senza misure restituisce una stringa vuota, anche con ancheVerde', () => {
    expect(avvisoPneumatici([])).toBe('');
    expect(avvisoPneumatici([], { ancheVerde: true })).toBe('');
  });

  it('con tutte le misure verdi restituisce una stringa vuota', () => {
    expect(avvisoPneumatici([misura('ANT_SX', 6), misura('ANT_DX', 6)])).toBe('');
  });

  it('verde con ancheVerde: messaggio positivo, classe verde, nessun pulsante', () => {
    disegna([misura('ANT_SX', 6), misura('ANT_DX', 6)], {
      ancheVerde: true,
      prenota: '/officine/x',
    });
    expect(testoAvviso()).toBe('Tutti gli pneumatici misurati sono in buono stato.');
    const avviso = document.querySelector('.tc-avviso')!;
    expect(avviso.classList.contains('tc-avviso--verde')).toBe(true);
    expect(avviso.getAttribute('role')).toBe('status');
    expect(document.querySelector('a')).toBeNull();
  });

  it("una rossa e una gialla: l'avviso è rosso e nomina solo la rossa, al singolare", () => {
    disegna([misura('ANT_SX', 2.5), misura('POST_DX', 1.2)]);
    expect(testoAvviso()).toBe(
      'Posteriore destro (1,2 mm) è da sostituire: il battistrada è troppo basso per viaggiare sicuri. Contatta la tua officina il prima possibile.',
    );
    const avviso = document.querySelector('.tc-avviso')!;
    expect(avviso.classList.contains('tc-avviso--rosso')).toBe(true);
    expect(avviso.classList.contains('tc-avviso--giallo')).toBe(false);
    expect(avviso.getAttribute('role')).toBe('status');
    expect(testoAvviso()).not.toContain('Anteriore sinistro');
  });

  it('due rosse: plurale e posizioni in ordine anche se arrivano al contrario', () => {
    disegna([misura('POST_DX', 1.2), misura('ANT_SX', 1.0)]);
    expect(testoAvviso()).toBe(
      'Anteriore sinistro (1,0 mm), Posteriore destro (1,2 mm) sono da sostituire: il battistrada è troppo basso per viaggiare sicuri. Contatta la tua officina il prima possibile.',
    );
  });

  it('una sola gialla: avviso giallo, singolare e "sostituirlo"', () => {
    disegna([misura('ANT_DX', 2.5), misura('ANT_SX', 6)]);
    expect(testoAvviso()).toBe(
      'Anteriore destro (2,5 mm) si sta consumando: chiedi alla tua officina quando conviene sostituirlo.',
    );
    const avviso = document.querySelector('.tc-avviso')!;
    expect(avviso.classList.contains('tc-avviso--giallo')).toBe(true);
    expect(avviso.getAttribute('role')).toBe('status');
  });

  it('due gialle: plurale e "sostituirli"', () => {
    disegna([misura('POST_SX', 2.5), misura('ANT_SX', 2.0)]);
    expect(testoAvviso()).toBe(
      'Anteriore sinistro (2,0 mm), Posteriore sinistro (2,5 mm) si stanno consumando: chiedi alla tua officina quando conviene sostituirli.',
    );
  });

  it('la stagione conta: 3,5 mm è giallo se invernale, verde se estivo', () => {
    expect(avvisoPneumatici([misura('ANT_SX', 3.5, 'ESTIVO')])).toBe('');
    disegna([misura('ANT_SX', 3.5, 'INVERNALE')]);
    expect(testoAvviso()).toBe(
      'Anteriore sinistro (3,5 mm) si sta consumando: chiedi alla tua officina quando conviene sostituirlo.',
    );
    expect(document.querySelector('.tc-avviso--giallo')).not.toBeNull();
  });

  describe('pulsante di prenotazione', () => {
    it('rosso con prenota: link "Prenota la sostituzione" con l\'href dato', () => {
      disegna([misura('ANT_SX', 1.2)], { prenota: '/officine/x' });
      const a = document.querySelector('a.btn')!;
      expect(a.getAttribute('href')).toBe('/officine/x');
      expect(a.textContent!.replace(/\s+/g, ' ').trim()).toBe('Prenota la sostituzione');
    });

    it('giallo con prenota: link "Prenota un controllo"', () => {
      disegna([misura('ANT_SX', 2.5)], { prenota: '/officine/x' });
      const a = document.querySelector('a.btn')!;
      expect(a.getAttribute('href')).toBe('/officine/x');
      expect(a.textContent!.replace(/\s+/g, ' ').trim()).toBe('Prenota un controllo');
    });

    it("senza prenota non c'è nessun link", () => {
      disegna([misura('ANT_SX', 1.2)]);
      expect(document.querySelector('a')).toBeNull();
    });

    it('verde con ancheVerde e prenota: nessun link', () => {
      disegna([misura('ANT_SX', 6)], { ancheVerde: true, prenota: '/officine/x' });
      expect(document.querySelector('a')).toBeNull();
    });

    it("l'indirizzo con caratteri speciali è escapato e arriva intatto", () => {
      const prenota = '/officine/x?a=1&b=2"><script>';
      disegna([misura('ANT_SX', 1.2)], { prenota });
      expect(document.querySelector('a.btn')!.getAttribute('href')).toBe(prenota);
      expect(document.querySelector('script')).toBeNull();
    });
  });
});
