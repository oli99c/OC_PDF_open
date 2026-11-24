// Enregistre un Blob sous un nom (téléchargement navigateur).
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // laisser au navigateur le temps de lire l'URL avant de la libérer
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
