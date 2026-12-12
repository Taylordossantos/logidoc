import type { DocData, DocumentDetail, DocumentItem, Stats, Status } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? `Erro ${res.status}`, res.status);
  return body as T;
}

export const api = {
  list: (params: { status?: Status } = {}) => {
    const q = new URLSearchParams({ limit: "100" });
    if (params.status) q.set("status", params.status);
    return request<{ items: DocumentItem[]; total: number }>(`/api/documents?${q}`);
  },
  get: (id: string) => request<DocumentDetail>(`/api/documents/${id}`),
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<DocumentItem>("/api/documents", { method: "POST", body: form });
  },
  review: (id: string, data: DocData) =>
    request<DocumentItem>(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    }),
  reprocess: (id: string) =>
    request<DocumentItem>(`/api/documents/${id}/reprocess`, { method: "POST" }),
  remove: (id: string) => request<void>(`/api/documents/${id}`, { method: "DELETE" }),
  stats: () => request<Stats>("/api/stats"),
  fileUrl: (id: string) => `/api/documents/${id}/file`,
};
