/** Lo que se le pide al navegador en varias pantallas: copiar un texto y descargar un archivo. */

/** Copia un texto. Si el portapapeles no deja, lo selecciona en `field`, para copiarlo a mano. Dice si se copió. */
export async function copyText(text: string, field: () => HTMLInputElement | HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const shown = field();
    if (!shown) return false;
    shown.focus();
    shown.select();
    try {
      // Plan B para navegadores que no dejan usar navigator.clipboard.
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
}

export function downloadText(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // La descarga aún puede estar leyéndolo.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** La fecha de hoy, como 2026-12-24. */
export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
