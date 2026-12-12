import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { ExtractedForm } from "../components/ExtractedForm";
import { Stamp } from "../components/Stamp";
import { CTE_SECTIONS, DANFE_SECTIONS, fieldId, normalizePath, setPath } from "../fields";
import { DOC_LABEL, formatDateTime } from "../format";
import type { DocData, DocumentDetail } from "../types";

export function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [draft, setDraft] = useState<DocData | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<null | "salvando" | "reprocessando">(null);
  const [message, setMessage] = useState<{ tone: "ok" | "erro"; text: string } | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  // incrementar "version" busca o documento de novo
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let active = true;
    api
      .get(id!)
      .then((d) => {
        if (!active) return;
        setDoc(d);
        setDraft(d.data);
        setDirty(false);
      })
      .catch((err: Error) => active && setLoadError(err.message));
    return () => {
      active = false;
    };
  }, [id, version]);

  if (loadError) {
    return (
      <div className="space-y-4">
        <p className="text-erro">Não foi possível abrir o documento: {loadError}</p>
        <Link to="/" className="text-tinta underline">
          Voltar para a lista
        </Link>
      </div>
    );
  }
  if (!doc) return <p className="text-asfalto-3">Carregando…</p>;

  const sections =
    doc.docType === "danfe"
      ? DANFE_SECTIONS
      : doc.docType === "cte"
        ? CTE_SECTIONS
        : null;
  const errors = doc.issues.filter((i) => i.severidade === "erro");
  const warnings = doc.issues.filter((i) => i.severidade === "aviso");
  const numero = (doc.data?.numero as string | undefined) ?? null;

  async function save() {
    if (!draft) return;
    setBusy("salvando");
    setMessage(null);
    try {
      const updated = await api.review(doc!.id, draft);
      reload();
      setMessage(
        updated.status === "revisado"
          ? { tone: "ok", text: "Revisão salva. O documento foi marcado como revisado." }
          : { tone: "erro", text: "Revisão salva, mas ainda há erros para corrigir." },
      );
    } catch (err) {
      setMessage({
        tone: "erro",
        text: `Não foi possível salvar: ${(err as Error).message}`,
      });
    } finally {
      setBusy(null);
    }
  }

  async function reprocess() {
    setBusy("reprocessando");
    setMessage(null);
    try {
      await api.reprocess(doc!.id);
      reload();
      setMessage({ tone: "ok", text: "Documento lido de novo pela IA." });
    } catch (err) {
      setMessage({
        tone: "erro",
        text: `Não foi possível reprocessar: ${(err as Error).message}`,
      });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm("Excluir este documento e o histórico de extrações?")) return;
    await api.remove(doc!.id);
    navigate("/");
  }

  return (
    <div className="space-y-6">
      <Link to="/" className="text-sm text-asfalto-2 hover:text-asfalto">
        ← Documentos
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <h1 className="text-3xl">
            {doc.docType ? DOC_LABEL[doc.docType] : "Documento"}
            {numero && <span className="num"> nº {numero}</span>}
          </h1>
          <p className="mt-1 text-sm text-asfalto-2">
            {doc.fileName}, recebido em {formatDateTime(doc.createdAt)}
            {doc.reviewedAt && `, revisado em ${formatDateTime(doc.reviewedAt)}`}
          </p>
        </div>
        <div className="pr-2 pt-1">
          <Stamp key={`${doc.status}-${doc.updatedAt}`} status={doc.status} size="lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section
          aria-label="Documento original"
          className="lg:sticky lg:top-6 lg:self-start"
        >
          <div className="overflow-hidden rounded-lg border border-linha bg-papel">
            {doc.mimeType === "application/pdf" ? (
              <iframe
                src={api.fileUrl(doc.id)}
                title={`Documento original: ${doc.fileName}`}
                className="h-[60vh] w-full lg:h-[calc(100vh-10rem)]"
              />
            ) : (
              <img
                src={api.fileUrl(doc.id)}
                alt={`Documento original: ${doc.fileName}`}
                className="max-h-[calc(100vh-10rem)] w-full object-contain"
              />
            )}
          </div>
          <a
            href={api.fileUrl(doc.id)}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-sm text-tinta underline"
          >
            Abrir original em outra aba
          </a>
        </section>

        <section aria-label="Dados extraídos" className="space-y-6">
          {doc.status === "erro" && (
            <div className="rounded-lg border border-erro/30 bg-erro-claro px-4 py-3 text-sm">
              <p className="font-semibold text-erro">
                {doc.error ?? "A extração falhou."}
              </p>
              <p className="mt-1 text-asfalto-2">
                Tente ler de novo. Se continuar falhando, confira se o arquivo é um DANFE
                ou DACTE legível.
              </p>
            </div>
          )}

          {doc.issues.length > 0 && (
            <div className="rounded-lg border border-linha bg-papel px-4 py-3">
              <h2 className="text-lg">
                {errors.length > 0
                  ? `${errors.length} ${errors.length === 1 ? "erro precisa" : "erros precisam"} de correção`
                  : "Nenhum erro, só pontos para conferir"}
              </h2>
              <ul className="mt-2 space-y-1.5 text-sm">
                {[...errors, ...warnings].map((issue, i) => (
                  <li key={i} className="flex gap-2">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${issue.severidade === "erro" ? "bg-erro" : "bg-aviso"}`}
                      aria-label={issue.severidade}
                    />
                    <button
                      type="button"
                      className="text-left hover:underline"
                      onClick={() => {
                        const el = document.getElementById(
                          fieldId(normalizePath(issue.campo)),
                        );
                        el?.scrollIntoView({ behavior: "smooth", block: "center" });
                        el?.focus({ preventScroll: true });
                      }}
                    >
                      {issue.mensagem}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sections && draft && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
              className="space-y-6"
            >
              <ExtractedForm
                sections={sections}
                data={draft}
                issues={doc.issues}
                onChange={(path, value) => {
                  setDraft((d) => setPath(d, path, value));
                  setDirty(true);
                }}
              />

              <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t border-linha bg-patio/95 px-1 py-3 backdrop-blur">
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="rounded-md bg-tinta px-4 py-2.5 text-sm font-semibold text-white hover:bg-tinta/90 disabled:opacity-60"
                >
                  {busy === "salvando" ? "Salvando…" : "Salvar revisão"}
                </button>
                {dirty && (
                  <span className="text-sm text-asfalto-2">Alterações não salvas</span>
                )}
                {message && (
                  <span
                    role="status"
                    className={`text-sm ${message.tone === "ok" ? "text-tinta" : "text-erro"}`}
                  >
                    {message.text}
                  </span>
                )}
              </div>
            </form>
          )}

          {!sections && doc.status !== "erro" && (
            <p className="rounded-lg border border-linha bg-papel px-4 py-3 text-sm">
              O documento não foi reconhecido como DANFE nem como DACTE, então não há
              campos para revisar.
            </p>
          )}

          <div className="flex flex-wrap gap-3 border-t border-linha pt-4 text-sm">
            <button
              type="button"
              onClick={() => void reprocess()}
              disabled={busy !== null}
              className="rounded-md border border-linha bg-papel px-3 py-2 hover:border-asfalto disabled:opacity-60"
            >
              {busy === "reprocessando" ? "Lendo de novo…" : "Ler de novo com a IA"}
            </button>
            <button
              type="button"
              onClick={() => void remove()}
              className="rounded-md px-3 py-2 text-erro hover:bg-erro-claro"
            >
              Excluir documento
            </button>
          </div>

          {doc.extractions.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-asfalto-2">
                Histórico de leituras pela IA ({doc.extractions.length})
              </summary>
              <table className="mt-2 w-full text-left">
                <thead className="text-xs text-asfalto-3">
                  <tr>
                    <th className="py-1 font-normal">Quando</th>
                    <th className="py-1 font-normal">Modelo</th>
                    <th className="py-1 text-right font-normal">Tempo</th>
                    <th className="py-1 text-right font-normal">Tokens</th>
                    <th className="py-1 font-normal">Resultado</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {doc.extractions.map((x, i) => (
                    <tr key={i} className="border-t border-linha-2">
                      <td className="py-1">{formatDateTime(x.createdAt)}</td>
                      <td className="py-1">{x.model}</td>
                      <td className="py-1 text-right">
                        {(x.latencyMs / 1000).toFixed(1).replace(".", ",")} s
                      </td>
                      <td className="py-1 text-right">
                        {x.inputTokens != null
                          ? `${x.inputTokens} + ${x.outputTokens ?? 0}`
                          : "—"}
                      </td>
                      <td className={`py-1 ${x.success ? "" : "text-erro"}`}>
                        {x.success ? "ok" : x.error}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
