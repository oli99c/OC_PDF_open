// « Tout télécharger » : un seul fichier ZIP au lieu de plusieurs
// téléchargements d'affilée (que le navigateur peut bloquer).

/** Noms uniques dans l'archive : « a.pdf », « a (2).pdf », « a (3).pdf »… */
export function nomsUniques(noms: readonly string[]): string[] {
  const pris = new Set<string>();
  return noms.map((nom) => {
    let candidat = nom;
    const point = nom.lastIndexOf('.');
    const base = point > 0 ? nom.slice(0, point) : nom;
    const ext = point > 0 ? nom.slice(point) : '';
    for (let n = 2; pris.has(candidat.toLowerCase()); n++)
      candidat = `${base} (${n})${ext}`;
    pris.add(candidat.toLowerCase());
    return candidat;
  });
}

export async function zipper(
  fichiers: readonly { nom: string; blob: Blob }[]
): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const noms = nomsUniques(fichiers.map((f) => f.nom));
  fichiers.forEach((f, i) => zip.file(noms[i], f.blob));
  return zip.generateAsync({ type: 'blob' });
}
