import { describe, expect, it } from 'vitest';
import {
  langueOcrParDefaut,
  nomLangueOcr,
} from '../js/utils/ocr-language-defaults';

describe('OCR : langue par défaut et noms affichés', () => {
  it('coche la langue de l’interface si elle est disponible', () => {
    expect(langueOcrParDefaut('fr', ['eng', 'fra'])).toBe('fra');
    expect(langueOcrParDefaut('fr-FR', ['fra'])).toBe('fra');
    expect(langueOcrParDefaut('en', ['eng', 'fra'])).toBe('eng');
    expect(langueOcrParDefaut('de', ['eng', 'fra'])).toBeNull();
    expect(langueOcrParDefaut(undefined, ['eng'])).toBe('eng');
  });

  it('affiche le nom de la langue dans la langue de l’interface', () => {
    expect(nomLangueOcr('fra', 'French', 'fr')).toBe('Français');
    expect(nomLangueOcr('eng', 'English', 'fr')).toBe('Anglais');
    expect(nomLangueOcr('eng', 'English', 'en')).toBe('English');
    // codes composés : nom anglais, plus précis
    expect(nomLangueOcr('chi_sim', 'Chinese (Simplified)', 'fr')).toBe(
      'Chinese (Simplified)'
    );
  });
});
