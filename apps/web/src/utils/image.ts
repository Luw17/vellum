/**
 * Normalizes image URLs before saving/rendering:
 * - Converts Google Drive share links (`drive.google.com/file/d/<ID>/view` or `?id=<ID>`)
 *   into direct embeddable thumbnail URLs (`https://drive.google.com/thumbnail?id=<ID>&sz=w800`).
 */
export function normalizeImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const driveFileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${driveFileMatch[1]}&sz=w800`;
  }

  const driveOpenMatch = trimmed.match(
    /drive\.google\.com\/(?:open|uc)\?[^#]*[?&]?id=([a-zA-Z0-9_-]+)/i,
  );
  if (driveOpenMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${driveOpenMatch[1]}&sz=w800`;
  }

  return trimmed;
}

/**
 * Compresses a local image File (PNG/JPG/WebP/GIF) in the browser using Canvas
 * and returns a lightweight data URL (max 512px, WebP/JPEG) ready to save on a sheet/item.
 */
export function compressImageFileToDataUrl(file: File, maxDimension = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Selecione um arquivo de imagem válido (PNG, JPG ou WebP)."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo de imagem."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Imagem inválida ou corrompida."));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Contexto gráfico indisponível no navegador."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const webp = canvas.toDataURL("image/webp", 0.82);
        if (webp.startsWith("data:image/webp")) {
          resolve(webp);
        } else {
          resolve(canvas.toDataURL("image/jpeg", 0.84));
        }
      };
      img.src = String(reader.result ?? "");
    };
    reader.readAsDataURL(file);
  });
}
