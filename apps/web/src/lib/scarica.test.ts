// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scaricaCsv, scaricaJson } from './scarica';

let creaUrl: ReturnType<typeof vi.fn>;
let revoca: ReturnType<typeof vi.fn>;
let link: HTMLAnchorElement[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  link = [];
  creaUrl = vi.fn(() => 'blob:x');
  revoca = vi.fn();
  URL.createObjectURL = creaUrl as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = revoca as unknown as typeof URL.revokeObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    link.push(this);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const blobCreato = () => creaUrl.mock.calls[0]![0] as Blob;

describe('scaricaCsv', () => {
  it('crea un link con nome del file e fa clic', () => {
    scaricaCsv('clienti.csv', 'a;b');
    expect(link).toHaveLength(1);
    expect(link[0]!.download).toBe('clienti.csv');
    expect(link[0]!.href).toBe('blob:x');
  });

  it('il Blob è text/csv UTF-8 e inizia con il BOM (byte EF BB BF)', async () => {
    scaricaCsv('clienti.csv', 'à;b');
    const blob = blobCreato();
    expect(blob.type).toBe('text/csv;charset=utf-8');
    const byte = new Uint8Array(await blob.arrayBuffer());
    expect([...byte.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(byte)).toBe('﻿à;b');
  });
});

describe('scaricaJson', () => {
  it('scrive JSON con rientro di 2 spazi', async () => {
    scaricaJson('dati.json', { a: [1] });
    expect(link[0]!.download).toBe('dati.json');
    const blob = blobCreato();
    expect(blob.type).toBe('application/json;charset=utf-8');
    expect(await blob.text()).toBe('{\n  "a": [\n    1\n  ]\n}');
  });
});

describe('revoca del link', () => {
  it('revokeObjectURL parte dopo 1000 ms, non prima', () => {
    scaricaCsv('x.csv', 'a');
    vi.advanceTimersByTime(999);
    expect(revoca).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoca).toHaveBeenCalledExactlyOnceWith('blob:x');
  });
});
