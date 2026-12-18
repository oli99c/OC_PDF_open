import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { nomsUniques, zipper } from '../js/utils/zip-resultats';

describe('nomsUniques', () => {
  it('numérote les doublons sans toucher à l’extension', () => {
    expect(nomsUniques(['a.pdf', 'b.pdf', 'a.pdf', 'A.pdf', 'sans'])).toEqual([
      'a.pdf',
      'b.pdf',
      'a (2).pdf',
      'A (3).pdf',
      'sans',
    ]);
  });
});

describe('zipper', () => {
  it('met tous les fichiers dans l’archive', async () => {
    const blob = await zipper([
      { nom: 'x.pdf', blob: new Blob(['1']) },
      { nom: 'x.pdf', blob: new Blob(['22']) },
    ]);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(['x (2).pdf', 'x.pdf']);
    expect(await zip.file('x (2).pdf')!.async('string')).toBe('22');
  });
});
