// @vitest-environment happy-dom
import type { Stagione } from '@tyrecare/shared';
import { describe, expect, it } from 'vitest';
import type { PuntoMisura } from '../lib/salute';
import { graficoBattistrada } from './grafico-battistrada';

const punto = (data: string, mm: number): PuntoMisura => ({ data, km: null, mm });

const TRE_PUNTI: PuntoMisura[] = [
  punto('2025-03-15', 7),
  punto('2025-06-20', 3.5),
  punto('2025-09-10', 1.2),
];

// Contenitore creato dal test (non document.body): ogni disegno lo sostituisce
const contenitore = document.createElement('div');
const disegna = (punti: PuntoMisura[], stagione: Stagione = 'ESTIVO'): string => {
  const html = graficoBattistrada(punti, stagione);
  contenitore.innerHTML = html;
  return html;
};
const testi = (selettore: string): string[] =>
  [...contenitore.querySelectorAll(selettore)].map((e) => e.textContent!.trim());
const cerchi = (): Element[] => [...contenitore.querySelectorAll('circle.tc-grafico__punto')];

describe('graficoBattistrada', () => {
  it('con meno di due punti non disegna nulla', () => {
    expect(graficoBattistrada([], 'ESTIVO')).toBe('');
    expect(graficoBattistrada([punto('2025-03-15', 7)], 'ESTIVO')).toBe('');
  });

  it('disegna un cerchio per punto con la classe dello stato e il titolo esatto (ESTIVO)', () => {
    disegna(TRE_PUNTI, 'ESTIVO');
    expect(cerchi().map((c) => c.getAttribute('class'))).toEqual([
      'tc-grafico__punto tc-grafico__punto--verde',
      'tc-grafico__punto tc-grafico__punto--verde',
      'tc-grafico__punto tc-grafico__punto--rosso',
    ]);
    expect(testi('circle.tc-grafico__punto title')).toEqual([
      '15 marzo 2025: 7,0 mm, in buono stato',
      '20 giugno 2025: 3,5 mm, in buono stato',
      '10 settembre 2025: 1,2 mm, da sostituire',
    ]);
  });

  it('con 3,5 mm lo stato dipende dalla stagione (INVERNALE: da controllare)', () => {
    disegna(TRE_PUNTI, 'INVERNALE');
    expect(cerchi().map((c) => c.getAttribute('class'))).toEqual([
      'tc-grafico__punto tc-grafico__punto--verde',
      'tc-grafico__punto tc-grafico__punto--giallo',
      'tc-grafico__punto tc-grafico__punto--rosso',
    ]);
    expect(testi('circle.tc-grafico__punto title')[1]).toBe(
      '20 giugno 2025: 3,5 mm, da controllare',
    );
  });

  it("l'aria-label racconta primo e ultimo punto, nell'ordine dell'array", () => {
    disegna(TRE_PUNTI);
    expect(contenitore.querySelector('svg[role="img"]')!.getAttribute('aria-label')).toBe(
      'Battistrada da 7,0 mm il 15 marzo 2025 a 1,2 mm il 10 settembre 2025',
    );
    disegna([punto('2025-09-10', 1.2), punto('2025-03-15', 7)]);
    expect(contenitore.querySelector('svg[role="img"]')!.getAttribute('aria-label')).toBe(
      'Battistrada da 1,2 mm il 10 settembre 2025 a 7,0 mm il 15 marzo 2025',
    );
  });

  it('la legenda nomina la soglia consigliata della stagione e il limite di legge', () => {
    disegna(TRE_PUNTI, 'ESTIVO');
    const estiva = contenitore.querySelector('.tc-grafico__legenda')!.textContent!;
    expect(estiva).toContain('3 mm consigliati');
    expect(estiva).toContain('1,6 mm limite di legge');
    disegna(TRE_PUNTI, 'INVERNALE');
    const invernale = contenitore.querySelector('.tc-grafico__legenda')!.textContent!;
    expect(invernale).toContain('4 mm consigliati');
    expect(invernale).toContain('1,6 mm limite di legge');
  });

  it('senza punti sopra 8 mm la scala ha 5 righe e arriva a 8', () => {
    disegna(TRE_PUNTI);
    expect(contenitore.querySelectorAll('line.tc-grafico__griglia')).toHaveLength(5);
    expect(testi('text.tc-grafico__asse').filter((t) => /^\d+$/.test(t))).toEqual([
      '0',
      '2',
      '4',
      '6',
      '8',
    ]);
  });

  it('un punto a 9,2 mm alza la scala a 10 mm (6 righe)', () => {
    disegna([punto('2025-03-15', 9.2), ...TRE_PUNTI.slice(1)]);
    expect(contenitore.querySelectorAll('line.tc-grafico__griglia')).toHaveLength(6);
    expect(testi('text.tc-grafico__asse').filter((t) => /^\d+$/.test(t))).toEqual([
      '0',
      '2',
      '4',
      '6',
      '8',
      '10',
    ]);
  });

  it('due punti nello stesso giorno stanno al centro e non producono NaN', () => {
    const html = disegna([punto('2025-03-15', 7), punto('2025-03-15', 6.4)]);
    expect(html).not.toContain('NaN');
    expect(cerchi().map((c) => c.getAttribute('cx'))).toEqual(['170', '170']);
  });
});
