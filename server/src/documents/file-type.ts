/**
 * Identifica o tipo real do arquivo pelos primeiros bytes ("magic numbers"),
 * sem confiar na extensão nem no Content-Type enviado pelo navegador.
 */
const SIGNATURES: Array<{ mime: string; bytes: number[]; offset?: number }> = [
  { mime: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/webp", bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 }, // RIFF....WEBP
];

export const ACCEPTED_TYPES = SIGNATURES.map((s) => s.mime);

export function detectFileType(buffer: Buffer): string | null {
  const match = SIGNATURES.find(({ bytes, offset = 0 }) =>
    bytes.every((b, i) => buffer[offset + i] === b),
  );
  return match?.mime ?? null;
}
