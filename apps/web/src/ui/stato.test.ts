// @vitest-environment happy-dom
import type { StatoSalute } from '@tyrecare/shared';
import { describe, expect, it } from 'vitest';
import { badgeStato } from './stato';

const leggi = (html: string): HTMLElement => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
};

describe('badgeStato', () => {
  it.each<[StatoSalute, string, string]>([
    ['VERDE', 'verde', 'In buono stato'],
    ['GIALLO', 'giallo', 'Da controllare'],
    ['ROSSO', 'rosso', 'Da sostituire'],
  ])('%s: classe %s ed etichetta «%s», con icona', (stato, classe, etichetta) => {
    const badge = leggi(badgeStato(stato)).querySelector('.tc-stato');
    expect(badge?.classList.contains(`tc-stato--${classe}`)).toBe(true);
    expect(badge?.textContent?.trim()).toBe(etichetta);
    expect(badge?.querySelector('svg')).not.toBeNull();
  });

  it('senza dettaglio il testo non contiene il separatore', () => {
    const badge = leggi(badgeStato('ROSSO')).querySelector('.tc-stato');
    expect(badge?.textContent).not.toContain(' · ');
  });

  it('con dettaglio lo aggiunge dopo l’etichetta', () => {
    const badge = leggi(badgeStato('ROSSO', '2 pneumatici')).querySelector('.tc-stato');
    expect(badge?.textContent?.trim()).toBe('Da sostituire · 2 pneumatici');
  });

  it('il dettaglio è escapato: niente HTML iniettato', () => {
    const html = badgeStato('VERDE', '<b>2</b>');
    expect(html).toContain('&lt;b&gt;2&lt;/b&gt;');
    const div = leggi(html);
    expect(div.querySelector('b')).toBeNull();
    expect(div.textContent).toContain('<b>2</b>');
  });
});
