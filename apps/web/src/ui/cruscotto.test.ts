// @vitest-environment happy-dom
import { statoBattistrada, type Posizione, type Stagione } from '@tyrecare/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { Controllo, Misura } from '../lib/officina';
import { cruscotto, statoMisura } from './cruscotto';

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

const controllo = (misure: Misura[], km: number | null = 41250): Controllo => ({
  id: 'c1',
  eseguito_il: '2026-09-14',
  km,
  note: '',
  misure,
});

// Soglie vere (PLAN P10): estivi giallo sotto 3 mm, rosso sotto 1,6 mm
const quattro = (): Controllo =>
  controllo([
    misura('ANT_SX', 7),
    misura('ANT_DX', 2.5),
    misura('POST_SX', 1.2),
    misura('POST_DX', 3),
  ]);

const mostra = (html: string) => {
  document.body.innerHTML = html;
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('cruscotto', () => {
  it('i valori scelti danno gli stati voluti con le soglie vere', () => {
    expect(statoBattistrada(7, 'ESTIVO')).toBe('VERDE');
    expect(statoBattistrada(2.5, 'ESTIVO')).toBe('GIALLO');
    expect(statoBattistrada(1.2, 'ESTIVO')).toBe('ROSSO');
    expect(statoBattistrada(3, 'ESTIVO')).toBe('VERDE');
    expect(statoBattistrada(3.5, 'INVERNALE')).toBe('GIALLO');
  });

  it('mostra una voce per ruota, collegata al suo pneumatico, con la classe di stato giusta', () => {
    mostra(cruscotto(quattro()));

    const gruppo = document.querySelector('[role="group"]')!;
    expect(gruppo.getAttribute('aria-label')).toBe("Stato degli pneumatici all'ultimo controllo");

    const attesi = [
      ['p-ANT_SX', 'Anteriore sinistro: 7,0 mm, in buono stato', 'verde'],
      ['p-ANT_DX', 'Anteriore destro: 2,5 mm, da controllare', 'giallo'],
      ['p-POST_SX', 'Posteriore sinistro: 1,2 mm, da sostituire', 'rosso'],
      ['p-POST_DX', 'Posteriore destro: 3,0 mm, in buono stato', 'verde'],
    ];
    const link = gruppo.querySelectorAll('a');
    expect(link).toHaveLength(4);
    attesi.forEach(([id, etichetta, classe], i) => {
      expect(link[i]!.getAttribute('href')).toBe(`/pneumatico?id=${id}`);
      expect(link[i]!.getAttribute('aria-label')).toBe(
        `${etichetta}. Stato di salute dello pneumatico`,
      );
      expect(link[i]!.querySelector(`figure.tc-indicatore--${classe}`)).not.toBeNull();
    });
  });

  it("colora anche le ruote dell'auto con lo stato di ciascuna", () => {
    mostra(cruscotto(quattro()));
    const classi = [...document.querySelectorAll('.tc-auto__ruota')].map((r) =>
      r.getAttribute('class'),
    );
    expect(classi).toEqual([
      'tc-auto__ruota tc-auto__ruota--verde',
      'tc-auto__ruota tc-auto__ruota--giallo',
      'tc-auto__ruota tc-auto__ruota--rosso',
      'tc-auto__ruota tc-auto__ruota--verde',
    ]);
  });

  it('usa la soglia della stagione del pneumatico', () => {
    mostra(
      cruscotto(
        controllo([
          misura('ANT_SX', 3.5, 'INVERNALE'),
          misura('ANT_DX', 3.5, 'ESTIVO'),
          misura('POST_SX', 3.5, 'ESTIVO'),
          misura('POST_DX', 3.5, 'ESTIVO'),
        ]),
      ),
    );
    const figure = [...document.querySelectorAll('figure')].map((f) => f.className);
    expect(figure).toEqual([
      'tc-indicatore tc-indicatore--giallo',
      'tc-indicatore tc-indicatore--verde',
      'tc-indicatore tc-indicatore--verde',
      'tc-indicatore tc-indicatore--verde',
    ]);
  });

  it('con una ruota senza misura non mostra nulla', () => {
    const c = controllo([misura('ANT_SX', 7), misura('ANT_DX', 7), misura('POST_SX', 7)]);
    expect(cruscotto(c)).toBe('');
  });

  it('ignora la scorta: servono comunque le quattro ruote', () => {
    const c = controllo([
      misura('ANT_SX', 7),
      misura('ANT_DX', 7),
      misura('POST_SX', 7),
      misura('SCORTA', 7),
    ]);
    expect(cruscotto(c)).toBe('');
  });

  it('nota sotto il cruscotto: data, km e officina', () => {
    mostra(cruscotto(quattro(), 'Gomme Rossi'));
    expect(document.querySelector('.tc-hero__nota')!.textContent).toBe(
      'Ultimo controllo: 14 settembre 2026 · 41.250 km · Gomme Rossi',
    );
  });

  it('nota senza km né officina: solo la data; il testo è protetto', () => {
    mostra(cruscotto(controllo(quattro().misure, null), '<b>Rossi</b>'));
    expect(document.querySelector('.tc-hero__nota')!.textContent).toBe(
      'Ultimo controllo: 14 settembre 2026 · <b>Rossi</b>',
    );
    expect(document.querySelector('.tc-hero__nota b')).toBeNull();

    mostra(cruscotto(controllo(quattro().misure, null)));
    expect(document.querySelector('.tc-hero__nota')!.textContent).toBe(
      'Ultimo controllo: 14 settembre 2026',
    );
  });

  it("con ultimo: false cambia l'etichetta e toglie la nota", () => {
    mostra(cruscotto(quattro(), '', { ultimo: false }));
    expect(document.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe(
      'Stato degli pneumatici a questo controllo',
    );
    expect(document.querySelectorAll('figure')).toHaveLength(4);
    expect(document.querySelector('.tc-hero__nota')).toBeNull();
  });

  it('con collegamenti: false le ruote sono immagini senza link né suffisso', () => {
    mostra(cruscotto(quattro(), '', { collegamenti: false }));
    const immagini = document.querySelectorAll('[role="img"]');
    expect(immagini).toHaveLength(4);
    expect(immagini[2]!.getAttribute('aria-label')).toBe(
      'Posteriore sinistro: 1,2 mm, da sostituire',
    );
    expect(document.querySelectorAll('a')).toHaveLength(0);
  });
});

// Soglie lette da `statoBattistrada` (packages/shared/src/pneumatici.ts): ROSSO sotto 1,6 mm,
// GIALLO sotto 3 mm (estivo) o 4 mm (invernale), confronti stretti: il valore uguale dà lo stato superiore.
describe('statoMisura', () => {
  it.each<[Stagione, number, 'ROSSO' | 'GIALLO' | 'VERDE']>([
    ['ESTIVO', 1.5, 'ROSSO'],
    ['ESTIVO', 1.6, 'GIALLO'],
    ['ESTIVO', 1.7, 'GIALLO'],
    ['ESTIVO', 2.9, 'GIALLO'],
    ['ESTIVO', 3, 'VERDE'],
    ['ESTIVO', 3.1, 'VERDE'],
    ['INVERNALE', 1.5, 'ROSSO'],
    ['INVERNALE', 1.6, 'GIALLO'],
    ['INVERNALE', 1.7, 'GIALLO'],
    ['INVERNALE', 3.9, 'GIALLO'],
    ['INVERNALE', 4, 'VERDE'],
    ['INVERNALE', 4.1, 'VERDE'],
  ])('%s a %s mm: %s', (stagione, mm, atteso) => {
    expect(statoMisura(misura('ANT_SX', mm, stagione))).toBe(atteso);
  });

  it('le stesse mm danno stati diversi con stagioni diverse', () => {
    expect(statoMisura(misura('ANT_SX', 3.5, 'ESTIVO'))).toBe('VERDE');
    expect(statoMisura(misura('ANT_SX', 3.5, 'INVERNALE'))).toBe('GIALLO');
  });
});
