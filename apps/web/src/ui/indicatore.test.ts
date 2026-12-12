// @vitest-environment happy-dom
import type { StatoSalute } from '@tyrecare/shared';
import { describe, expect, it } from 'vitest';
import { indicatoreBattistrada } from './indicatore';

const disegna = (mm: number, stato: StatoSalute = 'VERDE'): HTMLElement => {
  const div = document.createElement('div');
  div.innerHTML = indicatoreBattistrada({
    posizione: 'Anteriore sinistro',
    sigla: 'Ant. SX',
    mm,
    stato,
  });
  return div;
};

/** Primo numero dello `stroke-dasharray` dell'elemento con la classe data. */
const lunghezza = (div: HTMLElement, classe: string): number =>
  parseFloat(div.querySelector(classe)?.getAttribute('stroke-dasharray')?.split(' ')[0] ?? 'NaN');

const circonferenza = (div: HTMLElement, classe: string): number =>
  parseFloat(div.querySelector(classe)?.getAttribute('stroke-dasharray')?.split(' ')[1] ?? 'NaN');

describe('indicatoreBattistrada', () => {
  it('espone un meter accessibile con valori e testo letto dai lettori di schermo', () => {
    const fig = disegna(6.5).querySelector('figure');
    expect(fig?.getAttribute('role')).toBe('meter');
    expect(fig?.getAttribute('aria-label')).toBe('Battistrada Anteriore sinistro');
    expect(fig?.getAttribute('aria-valuemin')).toBe('0');
    expect(fig?.getAttribute('aria-valuemax')).toBe('8');
    expect(fig?.getAttribute('aria-valuenow')).toBe('6.5');
    expect(fig?.getAttribute('aria-valuetext')).toBe('6,5 millimetri, in buono stato');
  });

  it.each<[StatoSalute, string]>([
    ['VERDE', 'verde'],
    ['GIALLO', 'giallo'],
    ['ROSSO', 'rosso'],
  ])('%s: applica solo la classe tc-indicatore--%s', (stato, classe) => {
    const fig = disegna(6.5, stato).querySelector('figure');
    const tutte = ['verde', 'giallo', 'rosso'];
    for (const c of tutte) {
      expect(fig?.classList.contains(`tc-indicatore--${c}`)).toBe(c === classe);
    }
  });

  it('la posizione è escapata, anche nell’aria-label: niente HTML né chiusura dell’attributo', () => {
    const div = document.createElement('div');
    div.innerHTML = indicatoreBattistrada({
      posizione: '"><b>x</b>',
      sigla: 'S',
      mm: 5,
      stato: 'VERDE',
    });
    expect(div.querySelector('figure')?.getAttribute('aria-label')).toBe('Battistrada "><b>x</b>');
    expect(div.querySelector('b')).toBeNull();
  });

  it('la sigla è escapata', () => {
    const div = document.createElement('div');
    div.innerHTML = indicatoreBattistrada({
      posizione: 'P',
      sigla: '<b>y</b>',
      mm: 5,
      stato: 'VERDE',
    });
    expect(div.querySelector('.tc-indicatore__sigla')?.textContent).toBe('<b>y</b>');
    expect(div.querySelector('b')).toBeNull();
  });

  it('mostra il valore con una cifra decimale', () => {
    const valore = disegna(5).querySelector('.tc-indicatore__valore');
    expect(valore?.textContent?.startsWith('5,0')).toBe(true);
  });

  it('l’arco è proporzionale ai mm: 4 mm = metà del binario', () => {
    const div = disegna(4);
    expect(lunghezza(div, '.tc-indicatore__arco')).toBeCloseTo(
      lunghezza(div, '.tc-indicatore__binario') / 2,
      5,
    );
  });

  it('l’arco si ferma al pieno sopra gli 8 mm', () => {
    const div = disegna(10);
    expect(lunghezza(div, '.tc-indicatore__arco')).toBeCloseTo(
      lunghezza(div, '.tc-indicatore__binario'),
      5,
    );
  });

  it('a 0 mm l’arco è vuoto', () => {
    expect(lunghezza(disegna(0, 'ROSSO'), '.tc-indicatore__arco')).toBe(0);
  });

  it('arco e binario hanno la stessa circonferenza', () => {
    const div = disegna(4);
    expect(circonferenza(div, '.tc-indicatore__arco')).toBeCloseTo(
      circonferenza(div, '.tc-indicatore__binario'),
      5,
    );
  });
});
