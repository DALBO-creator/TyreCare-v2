import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

vi.mock('./scarica', () => ({ scaricaCsv: vi.fn(), scaricaJson: vi.fn() }));

import { leggiFile } from './importa';

const file = (byte: Uint8Array<ArrayBuffer>) => new File([byte], 'clienti.csv');

describe('leggiFile', () => {
  it('legge un file UTF-8 così com’è', async () => {
    const byte = new TextEncoder().encode('Città;Né');
    expect(await leggiFile(file(byte))).toBe('Città;Né');
  });

  it('rilegge in Windows-1252 un file che non è UTF-8 valido', async () => {
    const byte = new Uint8Array([0x43, 0x69, 0x74, 0x74, 0xe0, 0x3b, 0x4e, 0xe9]);
    expect(await leggiFile(file(byte))).toBe('Città;Né');
  });

  it('toglie il BOM di un file UTF-8', async () => {
    const utf8 = new TextEncoder().encode('Città;Né');
    const testo = await leggiFile(file(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8])));
    expect(testo).toBe('Città;Né');
    expect(testo.charCodeAt(0)).toBe('C'.charCodeAt(0));
    expect(testo).not.toContain('﻿');
  });

  it('un file vuoto dà una stringa vuota', async () => {
    expect(await leggiFile(file(new Uint8Array([])))).toBe('');
  });

  it('un UTF-8 valido con «é» (C3 A9) resta «é», non «Ã©»', async () => {
    const testo = await leggiFile(file(new Uint8Array([0xc3, 0xa9])));
    expect(testo).toBe('é');
    expect(testo).not.toBe('Ã©');
  });
});
