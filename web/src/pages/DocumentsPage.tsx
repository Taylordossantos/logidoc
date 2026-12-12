import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Stamp } from "../components/Stamp";
import { UploadZone } from "../components/UploadZone";
import { DOC_LABEL, formatDateTime, formatMoney, summarize } from "../format";
import type { DocumentItem, Stats, Status } from "../types";

const FILTERS: Array<{ label: string; status?: Status }> = [
  { label: "Todos" },
  { label: "Revisar", status: "revisar" },
  { label: "Conferidos", status: "extraido" },
  { label: "Revisados", status: "revisado" },
  { label: "Falharam", status: "erro" },
];

const EXAMPLES = [
  { file: "danfe-01.pdf", label: "NF-e de café em grãos" },
  { file: "danfe-02.pdf", label: "NF-e de varejo com desconto" },
  { file: "cte-01.pdf", label: "CT-e rodoviário" },
  { file: "danfe-01-foto.jpg", label: "Foto de NF-e (JPG)" },
];

export function DocumentsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Status | undefined>();
  const [docs, setDocs] = useState<DocumentItem[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  // incrementar "version" recarrega a lista (ex.: depois de um envio)
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([api.list({ status: filter }), api.stats()])
      .then(([list, s]) => {
        if (!active) return;
        setDocs(list.items);
        setStats(s);
        setError(null);
      })
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [filter, version]);

  const pending = stats?.documentos.revisar ?? 0;
  const total = stats
    ? Object.values(stats.documentos).reduce((a, b) => a + (b ?? 0), 0)
    : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Documentos</h1>
          {stats && total > 0 && (
            <p className="mt-1 text-asfalto-2">
              {total} {total === 1 ? "documento" : "documentos"}
              {pending > 0 && (
                <>
                  , <strong className="text-erro">{pending} aguardando revisão</strong>
                </>
              )}
            </p>
          )}
        </div>
        {stats && stats.ia.chamadas > 0 && <AiStats stats={stats} />}
      </div>

      <UploadZone onUploaded={() => setVersion((v) => v + 1)} />

      <section aria-label="Lista de documentos" className="space-y-3">
        <div role="tablist" className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              role="tab"
              aria-selected={filter === f.status}
              onClick={() => setFilter(f.status)}
              className={`rounded-md px-3 py-1.5 text-sm ${
                filter === f.status
                  ? "bg-asfalto text-white"
                  : "text-asfalto-2 hover:bg-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {error && (
          <p className="rounded-md bg-erro-claro px-4 py-3 text-sm text-erro">
            Não foi possível carregar os documentos: {error}
          </p>
        )}

        {docs && docs.length === 0 && (
          <div className="rounded-lg border border-linha bg-papel px-6 py-10">
            {filter ? (
              <p className="text-asfalto-2">Nenhum documento com essa situação.</p>
            ) : (
              <>
                <h2 className="text-lg">Nenhum documento enviado ainda</h2>
                <p className="mt-1 text-asfalto-2">
                  Sem uma nota à mão? Baixe um dos exemplos fictícios e solte na área
                  acima.
                </p>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {EXAMPLES.map((e) => (
                    <li key={e.file}>
                      <a
                        href={`/exemplos/${e.file}`}
                        download
                        className="inline-block rounded-md border border-linha px-3 py-1.5 text-sm hover:border-asfalto"
                      >
                        {e.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {docs && docs.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-linha bg-papel">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-linha text-asfalto-3">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Documento</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">
                    Emitente
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">Valor</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">
                    Recebido
                  </th>
                  <th className="px-4 py-2.5 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((doc) => {
                  const s = summarize(doc);
                  return (
                    <tr
                      key={doc.id}
                      onClick={() => navigate(`/documentos/${doc.id}`)}
                      className="cursor-pointer border-b border-linha-2 last:border-0 hover:bg-patio/60"
                    >
                      <td className="px-4 py-3">
                        <Link
                          to={`/documentos/${doc.id}`}
                          className="font-semibold hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {doc.docType ? DOC_LABEL[doc.docType] : "—"}
                          {s.numero && <span className="num"> nº {s.numero}</span>}
                        </Link>
                        <div className="max-w-56 truncate text-xs text-asfalto-3">
                          {doc.fileName}
                        </div>
                        <div className="mt-0.5 max-w-56 truncate text-xs md:hidden">
                          {s.emitente}
                        </div>
                      </td>
                      <td className="hidden max-w-72 truncate px-4 py-3 md:table-cell">
                        {s.emitente ?? "—"}
                      </td>
                      <td className="num whitespace-nowrap px-4 py-3 text-right">
                        {formatMoney(s.valor)}
                      </td>
                      <td className="num hidden px-4 py-3 text-asfalto-2 lg:table-cell">
                        {formatDateTime(doc.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Stamp status={doc.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function AiStats({ stats }: { stats: Stats }) {
  const { ia } = stats;
  const seconds = (ms: number | null) =>
    ms === null
      ? "—"
      : `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
  return (
    <dl className="flex gap-6 text-sm">
      <div>
        <dt className="text-asfalto-3">Leitura pela IA</dt>
        <dd className="num font-semibold">
          {seconds(ia.latenciaMediaMs)} em média, {seconds(ia.latenciaP95Ms)} no p95
        </dd>
      </div>
      <div>
        <dt className="text-asfalto-3">Chamadas com falha</dt>
        <dd className="num font-semibold">
          {ia.falhas} de {ia.chamadas}
        </dd>
      </div>
    </dl>
  );
}
