// @vitest-environment happy-dom
import type { StatoSalute } from '@tyrecare/shared';
import { describe, expect, it } from 'vitest';
import { autoDallAlto, type StatiRuote } from './auto';
import { STATI } from './stato';

const disegna = (stati: StatiRuote): HTMLElement => {
  const div = document.createElement('div');
  div.innerHTML = autoDallAlto(stati);
  return div;
};

const POSIZIONI: Record<keyof StatiRuote, [number, number]> = {
  as: [5, 54],
  ad: [137, 54],
  ps: [5, 216],
  pd: [137, 216],
};

const ruota = (div: HTMLElement, quale: keyof StatiRuote): Element | null => {
  const [x, y] = POSIZIONI[quale];
  return div.querySelector(`rect.tc-auto__ruota[x="${x}"][y="${y}"]`);
};

describe('autoDallAlto', () => {
  it('disegna quattro ruote', () => {
    expect(
      disegna({ as: 'VERDE', ad: 'VERDE', ps: 'VERDE', pd: 'VERDE' }).querySelectorAll(
        'rect.tc-auto__ruota',
      ),
    ).toHaveLength(4);
  });

  it.each<[string, StatiRuote]>([
    ['as rosso, ps giallo', { as: 'ROSSO', ad: 'VERDE', ps: 'GIALLO', pd: 'VERDE' }],
    ['pd rosso, as verde', { as: 'VERDE', ad: 'GIALLO', ps: 'VERDE', pd: 'ROSSO' }],
    ['ad rosso, ps verde', { as: 'GIALLO', ad: 'ROSSO', ps: 'VERDE', pd: 'GIALLO' }],
  ])('ogni ruota ha la classe del suo stato (%s)', (_nome, stati) => {
    const div = disegna(stati);
    for (const quale of Object.keys(POSIZIONI) as (keyof StatiRuote)[]) {
      const el = ruota(div, quale);
      expect(el, quale).not.toBeNull();
      const stato: StatoSalute = stati[quale];
      expect([...(el?.classList ?? [])], quale).toEqual([
        'tc-auto__ruota',
        `tc-auto__ruota--${STATI[stato].classe}`,
      ]);
    }
  });

  it('l’svg è decorativo: aria-hidden e non focalizzabile', () => {
    const svg = disegna({ as: 'VERDE', ad: 'VERDE', ps: 'VERDE', pd: 'VERDE' }).querySelector(
      'svg.tc-auto',
    );
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
  });
});
