import { afterEach, describe, expect, it, vi } from 'vitest';
import { traiterSuppression } from '../js/utils/editor-extras';
import {
  lireNomDuCompte,
  nomDepuisIdentifiant,
  nomDuCompte,
} from '../js/utils/editor-author';

const portee = (ids: string[]) => ({
  getSelectedAnnotations: () =>
    ids.map((id) => ({ object: { id, pageIndex: 2 } })),
  deleteAnnotations: vi.fn(),
  getActiveTool: (): null => null,
  setSelection: vi.fn(),
  setActiveTool: vi.fn(),
});

function presser(
  key: string,
  cible: HTMLElement,
  p: ReturnType<typeof portee>
) {
  let pris = false;
  document.body.append(cible);
  const h = (e: KeyboardEvent) => (pris = traiterSuppression(e, p));
  document.addEventListener('keydown', h);
  cible.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  );
  document.removeEventListener('keydown', h);
  return pris;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('Suppr dans l’éditeur', () => {
  it.each(['Delete', 'Backspace'])('%s supprime la sélection', (key) => {
    const p = portee(['a', 'b']);
    expect(presser(key, document.createElement('div'), p)).toBe(true);
    expect(p.deleteAnnotations).toHaveBeenCalledWith([
      { pageIndex: 2, id: 'a' },
      { pageIndex: 2, id: 'b' },
    ]);
  });

  it('ne supprime rien pendant une saisie, ni sans sélection', () => {
    const saisie = portee(['a']);
    expect(presser('Delete', document.createElement('input'), saisie)).toBe(
      false
    );
    const texte = document.createElement('div');
    texte.setAttribute('contenteditable', 'true');
    expect(presser('Backspace', texte, saisie)).toBe(false);
    expect(saisie.deleteAnnotations).not.toHaveBeenCalled();
    expect(presser('Delete', document.createElement('div'), portee([]))).toBe(
      false
    );
  });
});

describe('Nom sur les annotations', () => {
  it('lit le nom du compte, sinon le déduit de l’identifiant', () => {
    expect(
      nomDuCompte({
        clientPrincipal: {
          userDetails: 'x@exemple.fr',
          claims: [{ typ: 'name', val: 'Jean Martin' }],
        },
      })
    ).toBe('Jean Martin');
    expect(
      nomDuCompte({
        clientPrincipal: { userDetails: 'anne-lise.roy@exemple.fr' },
      })
    ).toBe('Anne-Lise Roy');
    expect(nomDepuisIdentifiant('Jean Martin')).toBe('Jean Martin');
    expect(nomDuCompte({ clientPrincipal: null })).toBeNull();
  });

  it('ignore une page HTML ou une panne du service', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('<html>', { headers: { 'content-type': 'text/html' } })
      )
    );
    expect(await lireNomDuCompte('/moi')).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('hors ligne')));
    expect(await lireNomDuCompte('/moi')).toBeNull();
    expect(await lireNomDuCompte(undefined)).toBeNull();
  });
});
