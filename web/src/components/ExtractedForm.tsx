import type { ReactNode } from "react";
import {
  fieldId,
  fromInput,
  getPath,
  normalizePath,
  toInput,
  type Field,
  type Section,
} from "../fields";
import type { DocData, Issue } from "../types";

interface Props {
  sections: Section[];
  data: DocData;
  issues: Issue[];
  onChange: (path: string, value: unknown) => void;
}

const SPAN = {
  1: "sm:col-span-1",
  2: "sm:col-span-2",
  3: "sm:col-span-3",
  4: "sm:col-span-4",
};

/** Pendências indexadas pelo caminho do campo ("emitente.cnpj"). */
function indexIssues(issues: Issue[]) {
  const map = new Map<string, Issue[]>();
  for (const issue of issues) {
    const key = normalizePath(issue.campo);
    map.set(key, [...(map.get(key) ?? []), issue]);
  }
  return map;
}

export function ExtractedForm({ sections, data, issues, onChange }: Props) {
  const byField = indexIssues(issues);

  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <fieldset key={section.title} className="min-w-0">
          <legend className="mb-2 text-base font-bold [font-stretch:82%]">
            {section.title}
          </legend>
          {section.fields && (
            <FieldGrid>
              {section.fields.map((f) => (
                <FieldBox
                  key={f.path}
                  field={f}
                  value={getPath(data, f.path)}
                  issues={byField.get(f.path)}
                  onChange={onChange}
                />
              ))}
            </FieldGrid>
          )}
          {section.special === "itens" && (
            <ItemsTable data={data} byField={byField} onChange={onChange} />
          )}
          {section.special === "documentosOriginarios" && (
            <ChavesList data={data} byField={byField} onChange={onChange} />
          )}
        </fieldset>
      ))}
    </div>
  );
}

/**
 * Grade de caixas com borda compartilhada, como os campos impressos no
 * DANFE: rótulo pequeno em cima, valor embaixo.
 */
function FieldGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-linha bg-linha sm:grid-cols-4">
      {children}
    </div>
  );
}

function issueTone(issues?: Issue[]) {
  if (!issues?.length) return null;
  return issues.some((i) => i.severidade === "erro") ? "erro" : "aviso";
}

function FieldBox({
  field,
  value,
  issues,
  onChange,
}: {
  field: Field;
  value: unknown;
  issues?: Issue[];
  onChange: Props["onChange"];
}) {
  const id = fieldId(field.path);
  const tone = issueTone(issues);
  const kind = field.kind ?? "text";
  const numeric = kind === "money" || kind === "qty";

  return (
    <div
      className={`col-span-1 ${SPAN[field.span ?? 1]} px-3 pb-2 pt-1.5 ${
        tone === "erro"
          ? "bg-erro-claro"
          : tone === "aviso"
            ? "bg-aviso-claro"
            : "bg-papel"
      }`}
    >
      <label htmlFor={id} className="block text-xs text-asfalto-3">
        {field.label}
        {kind === "money" && " (R$)"}
      </label>
      <input
        id={id}
        type={kind === "date" ? "date" : "text"}
        inputMode={numeric ? "decimal" : undefined}
        maxLength={kind === "uf" ? 2 : undefined}
        value={toInput(value, kind)}
        onChange={(e) =>
          onChange(
            field.path,
            kind === "uf"
              ? fromInput(e.target.value.toUpperCase())
              : fromInput(e.target.value),
          )
        }
        aria-invalid={tone === "erro" || undefined}
        aria-describedby={issues?.length ? `${id}-msg` : undefined}
        className={`mt-0.5 w-full rounded-sm bg-transparent py-0.5 text-[0.95rem] outline-none focus:bg-tinta-claro ${
          numeric || kind === "code" ? "num" : ""
        } ${numeric ? "text-right" : ""} ${kind === "code" && field.span === 4 ? "tracking-wide" : ""}`}
      />
      {issues?.map((issue, i) => (
        <p
          key={i}
          id={i === 0 ? `${id}-msg` : undefined}
          className={`mt-1 text-xs ${issue.severidade === "erro" ? "text-erro" : "text-aviso"}`}
        >
          {issue.mensagem}
        </p>
      ))}
    </div>
  );
}

const ITEM_COLS: Field[] = [
  { path: "descricao", label: "Descrição" },
  { path: "ncm", label: "NCM", kind: "code" },
  { path: "cfop", label: "CFOP", kind: "code" },
  { path: "unidade", label: "Un." },
  { path: "quantidade", label: "Qtd.", kind: "qty" },
  { path: "valorUnitario", label: "Unitário", kind: "money" },
  { path: "valorTotal", label: "Total", kind: "money" },
];

function ItemsTable({
  data,
  byField,
  onChange,
}: {
  data: DocData;
  byField: Map<string, Issue[]>;
  onChange: Props["onChange"];
}) {
  const itens = (data.itens as Record<string, unknown>[] | undefined) ?? [];
  const sectionIssues = byField.get("itens");

  return (
    <div className="space-y-2">
      {sectionIssues?.map((i, k) => (
        <p key={k} className="text-sm text-erro">
          {i.mensagem}
        </p>
      ))}
      <div className="overflow-x-auto rounded-md border border-linha bg-papel">
        <table className="w-full min-w-[780px] text-sm">
          <thead className="border-b border-linha text-xs text-asfalto-3">
            <tr>
              {ITEM_COLS.map((c) => (
                <th
                  key={c.path}
                  className={`px-2 py-1.5 font-normal ${c.kind === "money" || c.kind === "qty" ? "text-right" : "text-left"}`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {itens.map((item, row) => {
              return (
                <tr key={row} className="border-b border-linha-2 align-top last:border-0">
                  {ITEM_COLS.map((c) => {
                    const path = `itens.${row}.${c.path}`;
                    const tone = issueTone(byField.get(path));
                    const numeric = c.kind === "money" || c.kind === "qty";
                    return (
                      <td
                        key={c.path}
                        className={`px-1 py-1 ${tone === "erro" ? "bg-erro-claro" : tone === "aviso" ? "bg-aviso-claro" : ""}`}
                      >
                        <input
                          id={fieldId(path)}
                          aria-label={`${c.label} do item ${row + 1}`}
                          value={toInput(item[c.path], c.kind)}
                          onChange={(e) => onChange(path, fromInput(e.target.value))}
                          className={`w-full min-w-0 rounded-sm bg-transparent px-1 py-0.5 outline-none focus:bg-tinta-claro ${
                            numeric ? "num text-right" : c.kind === "code" ? "num" : ""
                          } ${c.path === "descricao" ? "min-w-64" : ""}`}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {ITEM_COLS.flatMap((c) =>
        itens.flatMap((_, row) =>
          (byField.get(`itens.${row}.${c.path}`) ?? []).map((issue, k) => (
            <p
              key={`${row}-${c.path}-${k}`}
              className={`text-xs ${issue.severidade === "erro" ? "text-erro" : "text-aviso"}`}
            >
              Item {row + 1}: {issue.mensagem}
            </p>
          )),
        ),
      )}
    </div>
  );
}

function ChavesList({
  data,
  byField,
  onChange,
}: {
  data: DocData;
  byField: Map<string, Issue[]>;
  onChange: Props["onChange"];
}) {
  const chaves = (data.documentosOriginarios as string[] | undefined) ?? [];
  const id = fieldId("documentosOriginarios");
  const issues = [...byField.entries()].filter(([k]) =>
    k.startsWith("documentosOriginarios"),
  );

  return (
    <div className="rounded-md border border-linha bg-papel px-3 pb-2 pt-1.5">
      <label htmlFor={id} className="block text-xs text-asfalto-3">
        Chaves de acesso, uma por linha
      </label>
      <textarea
        id={id}
        rows={Math.max(2, chaves.length + 1)}
        value={chaves.join("\n")}
        onChange={(e) =>
          onChange(
            "documentosOriginarios",
            e.target.value.split("\n").filter((l) => l.trim() !== ""),
          )
        }
        className="num mt-0.5 w-full resize-y rounded-sm bg-transparent py-0.5 tracking-wide outline-none focus:bg-tinta-claro"
      />
      {issues.flatMap(([, list]) =>
        list.map((issue, k) => (
          <p
            key={`${issue.campo}-${k}`}
            className={`mt-1 text-xs ${issue.severidade === "erro" ? "text-erro" : "text-aviso"}`}
          >
            {issue.mensagem}
          </p>
        )),
      )}
    </div>
  );
}
