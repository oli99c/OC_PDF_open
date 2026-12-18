import { describe, expect, it } from 'vitest';
import { regrouperCategories } from '../js/utils/home-categories';

const cat = (name: string, ...tools: string[]) => ({ name, tools });

describe('regrouperCategories', () => {
  it('regroupe les conversions et rattache les catégories d’un seul outil', () => {
    const r = regrouperCategories([
      cat('Popular Tools', 'edit'),
      cat('Edit & Annotate', 'page-numbers'),
      cat('Convert to PDF', 'image', 'word', 'excel'),
      cat('Convert from PDF', 'pdf-to-excel'),
      cat('Organize & Manage', 'ocr', 'rotate'),
      cat('Secure PDF', 'unlock', 'metadata'),
    ]);
    expect(r.map((c) => c.name)).toEqual([
      'Popular Tools',
      'Convert',
      'Organize & Manage',
      'Secure PDF',
    ]);
    expect(r[1].tools).toEqual(['image', 'word', 'excel', 'pdf-to-excel']);
    expect(r[2].tools).toEqual(['page-numbers', 'ocr', 'rotate']);
  });

  it('ne touche pas aux grandes catégories', () => {
    const entree = [
      cat('Convert to PDF', 'a', 'b', 'c', 'd'),
      cat('Convert from PDF', 'e', 'f'),
      cat('Organize & Manage', 'g', 'h', 'i', 'j', 'k'),
      cat('Secure PDF', 'l'),
    ];
    expect(regrouperCategories(entree)).toEqual(entree);
  });

  it('ne modifie pas la liste reçue', () => {
    const entree = [cat('Convert to PDF', 'a'), cat('Convert from PDF', 'b')];
    regrouperCategories(entree);
    expect(entree[0]).toEqual(cat('Convert to PDF', 'a'));
  });
});
