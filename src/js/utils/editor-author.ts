// Nom affiché sur les annotations, à la place de « Guest ».
// 1. compte connecté, si l'hébergeur l'expose (VITE_USER_INFO_URL, format
//    Azure Static Web Apps : { clientPrincipal: { userDetails, claims } }) ;
// 2. sinon, nom saisi une fois et gardé dans le navigateur.
import { getStoredItem, setStoredItem } from './safe-storage.js';

const CLE = 'bentopdf-annotation-author';

interface Principal {
  userDetails?: string;
  claims?: { typ?: string; val?: string }[];
}

/** « jean.martin@exemple.fr » → « Jean Martin » ; un vrai nom reste tel quel. */
export function nomDepuisIdentifiant(identifiant: string): string {
  const t = identifiant.trim();
  if (!t.includes('@')) return t;
  return t
    .split('@')[0]
    .split(/[._]+/)
    .filter(Boolean)
    .map((m) =>
      m
        .split('-')
        .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
        .join('-')
    )
    .join(' ');
}

export function nomDuCompte(reponse: unknown): string | null {
  const p = (reponse as { clientPrincipal?: Principal | null } | null)
    ?.clientPrincipal;
  if (!p) return null;
  const nom = p.claims?.find((c) => c.typ === 'name')?.val?.trim();
  return nom || nomDepuisIdentifiant(p.userDetails ?? '') || null;
}

export async function lireNomDuCompte(
  url: string | undefined = import.meta.env.VITE_USER_INFO_URL
): Promise<string | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) return null;
    return nomDuCompte(await r.json());
  } catch {
    return null;
  }
}

export const nomEnregistre = (): string | null =>
  getStoredItem(CLE)?.trim() || null;

export const enregistrerNom = (nom: string): boolean =>
  setStoredItem(CLE, nom.trim());
