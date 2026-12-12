export type Status = "processando" | "extraido" | "revisar" | "revisado" | "erro";
export type DocType = "danfe" | "cte" | "desconhecido";

export interface Issue {
  campo: string;
  severidade: "erro" | "aviso";
  mensagem: string;
}

export interface Extraction {
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  success: boolean;
  error: string | null;
  createdAt: string;
}

export type DocData = Record<string, unknown>;

export interface DocumentItem {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  docType: DocType | null;
  status: Status;
  data: DocData | null;
  issues: Issue[];
  error: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentItem {
  extractions: Extraction[];
}

export interface Stats {
  documentos: Partial<Record<Status, number>>;
  ia: {
    chamadas: number;
    falhas: number;
    latenciaMediaMs: number | null;
    latenciaP95Ms: number | null;
    tokensEntrada: number;
    tokensSaida: number;
  };
}
