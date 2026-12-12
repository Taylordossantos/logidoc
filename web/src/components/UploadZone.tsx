import { useRef, useState } from "react";
import { api } from "../api";
import type { DocumentItem } from "../types";

const ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";

interface Job {
  name: string;
  state: "enviando" | "ok" | "falha";
  message?: string;
}

/**
 * Área de envio: arrastar e soltar ou escolher arquivos.
 * Os arquivos são enviados um por vez; cada um vira uma linha de progresso.
 */
export function UploadZone({ onUploaded }: { onUploaded: (doc: DocumentItem) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);

  async function send(files: FileList | File[]) {
    for (const file of Array.from(files)) {
      setJobs((j) => [{ name: file.name, state: "enviando" } as Job, ...j].slice(0, 5));
      const update = (patch: Partial<Job>) =>
        setJobs((j) =>
          j.map((x) =>
            x.name === file.name && x.state === "enviando" ? { ...x, ...patch } : x,
          ),
        );
      try {
        const doc = await api.upload(file);
        update({ state: "ok" });
        onUploaded(doc);
      } catch (err) {
        update({ state: "falha", message: (err as Error).message });
      }
    }
  }

  return (
    <section aria-label="Enviar documentos">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void send(e.dataTransfer.files);
        }}
        className={`flex flex-col items-start gap-4 rounded-lg border-2 border-dashed px-6 py-6 transition-colors sm:flex-row sm:items-center ${
          dragging ? "border-tinta bg-tinta-claro" : "border-linha bg-papel"
        }`}
      >
        <div className="flex-1">
          <h2 className="text-xl">Solte aqui o DANFE ou o DACTE</h2>
          <p className="mt-1 text-sm text-asfalto-2">
            PDF ou foto (PNG, JPG, WEBP) de até 10 MB. A IA lê o documento e as regras
            conferem chave de acesso, CNPJs e totais.
          </p>
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="rounded-md bg-asfalto px-4 py-2.5 text-sm font-semibold text-white hover:bg-asfalto-2"
        >
          Escolher arquivos
        </button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void send(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {jobs.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm" aria-live="polite">
          {jobs.map((job, i) => (
            <li key={`${job.name}-${i}`} className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  job.state === "enviando"
                    ? "animate-pulse bg-asfalto-3"
                    : job.state === "ok"
                      ? "bg-tinta"
                      : "bg-erro"
                }`}
              />
              <span className="truncate">{job.name}</span>
              <span className="text-asfalto-3">
                {job.state === "enviando" && "lendo o documento…"}
                {job.state === "ok" && "pronto"}
                {job.state === "falha" && job.message}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
