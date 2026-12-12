import type { DocData, DocumentItem } from "./types";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatMoney = (v: unknown) => (typeof v === "number" ? brl.format(v) : "—");

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function formatCnpj(v: unknown): string {
  if (typeof v !== "string") return "—";
  if (v.length === 14)
    return v.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
  if (v.length === 11) return v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return v;
}

export const DOC_LABEL = {
  danfe: "NF-e",
  cte: "CT-e",
  desconhecido: "Desconhecido",
} as const;

const get = (data: DocData | null, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], data);

/** Resumo mostrado na lista: quem emitiu, número e valor principal. */
export function summarize(doc: DocumentItem) {
  const d = doc.data;
  return {
    numero: get(d, "numero") as string | undefined,
    emitente: get(d, "emitente.razaoSocial") as string | undefined,
    valor:
      doc.docType === "cte"
        ? get(d, "valores.valorPrestacao")
        : get(d, "totais.valorTotalNota"),
  };
}
