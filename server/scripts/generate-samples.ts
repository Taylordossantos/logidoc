/**
 * Gera PDFs fictícios de DANFE e DACTE a partir de samples/*.json.
 * Servem para a demo (download na tela inicial) e para a avaliação de
 * acurácia (npm run eval). Todos levam a marca "sem valor fiscal".
 *
 * Uso: npm run samples -w server
 */
import PDFDocument from "pdfkit";
import bwipjs from "bwip-js";
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Cte, Danfe } from "../src/extraction/schemas.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SAMPLES = path.join(ROOT, "samples");
const PUBLIC = path.resolve(ROOT, "../web/public/exemplos");

type Doc = InstanceType<typeof PDFDocument>;

const M = 28; // margem
const W = 595.28 - 2 * M; // largura útil A4

const brl = (n: number | null | undefined) =>
  n == null
    ? ""
    : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n: number | null | undefined) =>
  n == null ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const dateBR = (iso: string | null | undefined) =>
  iso ? iso.split("-").reverse().join("/") : "";
const cnpjMask = (v: string | null | undefined) => {
  if (!v) return "";
  if (v.length === 11) return v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return v.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
};
const chaveBlocks = (v: string | null | undefined) =>
  v ? v.match(/.{1,4}/g)!.join(" ") : "";

/** Caixa com rótulo pequeno em cima e valor embaixo, como no DANFE. */
function box(
  doc: Doc,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value = "",
  opts: { size?: number; align?: "left" | "right" | "center"; bold?: boolean } = {},
) {
  doc.lineWidth(0.6).rect(x, y, w, h).stroke("#000");
  doc
    .font("Helvetica")
    .fontSize(5.5)
    .fillColor("#000")
    .text(label, x + 2, y + 2, { width: w - 4, lineBreak: false });
  doc
    .font(opts.bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(opts.size ?? 8)
    .text(value, x + 3, y + h - (opts.size ?? 8) - 3, {
      width: w - 6,
      align: opts.align ?? "left",
      lineBreak: false,
      ellipsis: true,
    });
}

function sectionTitle(doc: Doc, y: number, title: string) {
  doc
    .font("Helvetica-Bold")
    .fontSize(6.5)
    .fillColor("#000")
    .text(title, M, y, { lineBreak: false });
  return y + 9;
}

function watermark(doc: Doc) {
  doc.save();
  doc.rotate(-35, { origin: [297, 420] });
  doc.font("Helvetica-Bold").fontSize(40).fillColor("#cc0000").opacity(0.12);
  doc.text("SEM VALOR FISCAL", 60, 380, { width: 480, align: "center" });
  doc
    .fontSize(22)
    .text("DOCUMENTO FICTÍCIO PARA TESTES", 60, 430, { width: 480, align: "center" });
  doc.restore();
  doc.opacity(1).fillColor("#000");
}

async function barcode(text: string) {
  return bwipjs.toBuffer({
    bcid: "code128",
    text,
    scale: 2,
    height: 9,
    includetext: false,
  });
}

async function header(
  doc: Doc,
  opts: {
    titulo: string;
    subtitulo: string;
    emitente: Danfe["emitente"];
    numero: string;
    serie: string;
    chave: string;
    extra: [string, string][];
  },
) {
  const y = M;
  const e = opts.emitente!;
  // bloco do emitente
  doc.lineWidth(0.6).rect(M, y, 230, 92).stroke();
  doc
    .font("Helvetica")
    .fontSize(5.5)
    .text("IDENTIFICAÇÃO DO EMITENTE", M + 3, y + 3);
  doc
    .font("Helvetica-Bold")
    .fontSize(10)
    .text(e.razaoSocial ?? "", M + 6, y + 20, { width: 218 });
  doc
    .font("Helvetica")
    .fontSize(7.5)
    .text(`${e.municipio ?? ""} - ${e.uf ?? ""}`, M + 6, y + 58, { width: 218 });
  doc.text("Telefone: (35) 0000-0000", M + 6, y + 70, { width: 218 });
  // título
  doc.rect(M + 230, y, 95, 92).stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(12)
    .text(opts.titulo, M + 230, y + 8, { width: 95, align: "center" });
  doc
    .font("Helvetica")
    .fontSize(6)
    .text(opts.subtitulo, M + 234, y + 24, { width: 87, align: "center" });
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .text(
      `Nº ${opts.numero.padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3")}`,
      M + 230,
      y + 62,
      { width: 95, align: "center" },
    );
  doc.text(`SÉRIE ${opts.serie.padStart(3, "0")}`, M + 230, y + 74, {
    width: 95,
    align: "center",
  });
  // código de barras e chave
  const bx = M + 325;
  const bw = W - 325;
  doc.rect(bx, y, bw, 40).stroke();
  doc.image(await barcode(opts.chave), bx + 8, y + 6, { width: bw - 16, height: 28 });
  box(doc, bx, y + 40, bw, 24, "CHAVE DE ACESSO", chaveBlocks(opts.chave), {
    size: 7,
    align: "center",
    bold: true,
  });
  doc.rect(bx, y + 64, bw, 28).stroke();
  doc
    .font("Helvetica")
    .fontSize(6)
    .text(
      "Consulta de autenticidade no portal nacional ou no site da Sefaz autorizadora",
      bx + 4,
      y + 70,
      { width: bw - 8, align: "center" },
    );

  let yy = y + 92;
  const colW = W / opts.extra.length;
  opts.extra.forEach(([label, value], i) =>
    box(doc, M + i * colW, yy, colW, 20, label, value),
  );
  yy += 20;
  return yy;
}

async function danfe(doc: Doc, d: Danfe) {
  let y = await header(doc, {
    titulo: "DANFE",
    subtitulo:
      "Documento Auxiliar da Nota Fiscal Eletrônica\n\n0 - ENTRADA\n1 - SAÍDA    [ 1 ]",
    emitente: d.emitente,
    numero: d.numero ?? "",
    serie: d.serie ?? "",
    chave: d.chaveAcesso ?? "",
    extra: [
      ["NATUREZA DA OPERAÇÃO", d.naturezaOperacao ?? ""],
      [
        "PROTOCOLO DE AUTORIZAÇÃO DE USO",
        `131${(d.numero ?? "").padStart(12, "0")} ${dateBR(d.dataEmissao)} 10:42:17`,
      ],
    ],
  });
  const third = W / 3;
  box(doc, M, y, third, 20, "INSCRIÇÃO ESTADUAL", d.emitente?.inscricaoEstadual ?? "");
  box(doc, M + third, y, third, 20, "INSC. ESTADUAL DO SUBST. TRIB.", "");
  box(doc, M + 2 * third, y, third, 20, "CNPJ", cnpjMask(d.emitente?.cnpj));
  y += 26;

  y = sectionTitle(doc, y, "DESTINATÁRIO / REMETENTE");
  const de = d.destinatario!;
  box(doc, M, y, W * 0.6, 20, "NOME / RAZÃO SOCIAL", de.nome ?? "");
  box(doc, M + W * 0.6, y, W * 0.25, 20, "CNPJ / CPF", cnpjMask(de.cpfCnpj));
  box(doc, M + W * 0.85, y, W * 0.15, 20, "DATA DA EMISSÃO", dateBR(d.dataEmissao));
  y += 20;
  box(doc, M, y, W * 0.45, 20, "ENDEREÇO", "Rua Fictícia, 100 - Centro");
  box(doc, M + W * 0.45, y, W * 0.3, 20, "MUNICÍPIO", de.municipio ?? "");
  box(doc, M + W * 0.75, y, W * 0.1, 20, "UF", de.uf ?? "");
  box(doc, M + W * 0.85, y, W * 0.15, 20, "DATA DA SAÍDA", dateBR(d.dataEmissao));
  y += 26;

  y = sectionTitle(doc, y, "CÁLCULO DO IMPOSTO");
  const t = d.totais!;
  const sixth = W / 6;
  [
    ["BASE DE CÁLC. DO ICMS", t.valorIcms ? brl(t.valorIcms / 0.12) : "0,00"],
    ["VALOR DO ICMS", brl(t.valorIcms ?? 0)],
    ["BASE DE CÁLC. ICMS S.T.", "0,00"],
    ["VALOR DO ICMS SUBST.", brl(t.valorIcmsSt ?? 0)],
    ["VALOR APROX. TRIBUTOS", "0,00"],
    ["V. TOTAL PRODUTOS", brl(t.valorProdutos)],
  ].forEach(([l, v], i) =>
    box(doc, M + i * sixth, y, sixth, 20, l!, v, { align: "right" }),
  );
  y += 20;
  [
    ["VALOR DO FRETE", brl(t.valorFrete ?? 0)],
    ["VALOR DO SEGURO", brl(t.valorSeguro ?? 0)],
    ["DESCONTO", brl(t.valorDesconto ?? 0)],
    ["OUTRAS DESPESAS", brl(t.valorOutrasDespesas ?? 0)],
    ["VALOR TOTAL IPI", brl(t.valorIpi ?? 0)],
    ["V. TOTAL DA NOTA", brl(t.valorTotalNota)],
  ].forEach(([l, v], i) =>
    box(doc, M + i * sixth, y, sixth, 20, l!, v, { align: "right", bold: i === 5 }),
  );
  y += 26;

  y = sectionTitle(doc, y, "TRANSPORTADOR / VOLUMES TRANSPORTADOS");
  const tr = d.transporte ?? {};
  box(doc, M, y, W * 0.4, 20, "NOME / RAZÃO SOCIAL", tr.transportadora ?? "");
  box(doc, M + W * 0.4, y, W * 0.22, 20, "FRETE POR CONTA", tr.modalidadeFrete ?? "");
  box(doc, M + W * 0.62, y, W * 0.14, 20, "PLACA DO VEÍCULO", tr.placa ?? "");
  box(doc, M + W * 0.76, y, W * 0.24, 20, "CNPJ / CPF", cnpjMask(tr.cnpjTransportadora));
  y += 20;
  box(doc, M, y, W * 0.2, 20, "QUANTIDADE", qty(tr.quantidadeVolumes));
  box(doc, M + W * 0.2, y, W * 0.2, 20, "ESPÉCIE", tr.quantidadeVolumes ? "VOLUMES" : "");
  box(doc, M + W * 0.4, y, W * 0.3, 20, "PESO BRUTO", qty(tr.pesoBruto), {
    align: "right",
  });
  box(doc, M + W * 0.7, y, W * 0.3, 20, "PESO LÍQUIDO", qty(tr.pesoLiquido), {
    align: "right",
  });
  y += 26;

  y = sectionTitle(doc, y, "DADOS DOS PRODUTOS / SERVIÇOS");
  const cols: Array<[string, number, "left" | "right"]> = [
    ["CÓDIGO", 0.1, "left"],
    ["DESCRIÇÃO DO PRODUTO / SERVIÇO", 0.36, "left"],
    ["NCM/SH", 0.08, "left"],
    ["CFOP", 0.06, "left"],
    ["UN", 0.05, "left"],
    ["QUANT.", 0.1, "right"],
    ["V. UNITÁRIO", 0.12, "right"],
    ["V. TOTAL", 0.13, "right"],
  ];
  const drawRow = (values: string[], header: boolean) => {
    let x = M;
    const h = header ? 14 : 16;
    cols.forEach(([, frac, align], i) => {
      const w = W * frac;
      doc.lineWidth(0.6).rect(x, y, w, h).stroke();
      doc
        .font(header ? "Helvetica-Bold" : "Helvetica")
        .fontSize(header ? 5.5 : 7)
        .text(values[i] ?? "", x + 2, y + (header ? 4 : 5), {
          width: w - 4,
          align,
          lineBreak: false,
          ellipsis: true,
        });
      x += w;
    });
    y += h;
  };
  drawRow(
    cols.map((c) => c[0]),
    true,
  );
  for (const it of d.itens) {
    drawRow(
      [
        it.codigo ?? "",
        it.descricao ?? "",
        it.ncm ?? "",
        it.cfop ?? "",
        it.unidade ?? "",
        qty(it.quantidade),
        brl(it.valorUnitario),
        brl(it.valorTotal),
      ],
      false,
    );
  }
  y += 8;
  y = sectionTitle(doc, y, "DADOS ADICIONAIS");
  box(
    doc,
    M,
    y,
    W,
    40,
    "INFORMAÇÕES COMPLEMENTARES",
    "Documento gerado automaticamente para testes do projeto LogiDoc. Empresas e valores fictícios.",
    { size: 7 },
  );
}

async function dacte(doc: Doc, c: Cte) {
  let y = await header(doc, {
    titulo: "DACTE",
    subtitulo: "Documento Auxiliar do Conhecimento de Transporte Eletrônico",
    emitente: c.emitente,
    numero: c.numero ?? "",
    serie: c.serie ?? "",
    chave: c.chaveAcesso ?? "",
    extra: [
      ["MODAL", c.modal ?? ""],
      ["DATA E HORA DE EMISSÃO", `${dateBR(c.dataEmissao)} 08:15:02`],
      [
        "CFOP - NATUREZA DA PRESTAÇÃO",
        `${c.cfop ?? ""} - Prestação de serviço de transporte`,
      ],
    ],
  });
  const half = W / 2;
  box(doc, M, y, half, 20, "CNPJ DO EMITENTE", cnpjMask(c.emitente?.cnpj));
  box(
    doc,
    M + half,
    y,
    half,
    20,
    "INSCRIÇÃO ESTADUAL",
    c.emitente?.inscricaoEstadual ?? "",
  );
  y += 20;
  box(
    doc,
    M,
    y,
    half,
    20,
    "INÍCIO DA PRESTAÇÃO",
    `${c.inicioPrestacao?.municipio ?? ""} - ${c.inicioPrestacao?.uf ?? ""}`,
  );
  box(
    doc,
    M + half,
    y,
    half,
    20,
    "TÉRMINO DA PRESTAÇÃO",
    `${c.fimPrestacao?.municipio ?? ""} - ${c.fimPrestacao?.uf ?? ""}`,
  );
  y += 26;

  const parte = (titulo: string, p: Cte["remetente"], x: number) => {
    let yy = y;
    doc.lineWidth(0.6).rect(x, yy, half, 58).stroke();
    doc
      .font("Helvetica")
      .fontSize(5.5)
      .text(titulo, x + 3, yy + 3);
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .text(p?.nome ?? "", x + 4, yy + 13, { width: half - 8 });
    doc
      .font("Helvetica")
      .fontSize(7.5)
      .text(`Município: ${p?.municipio ?? ""}   UF: ${p?.uf ?? ""}`, x + 4, yy + 32, {
        width: half - 8,
      });
    doc.text(`CNPJ/CPF: ${cnpjMask(p?.cpfCnpj)}`, x + 4, yy + 44, { width: half - 8 });
    yy += 58;
    return yy;
  };
  parte("REMETENTE", c.remetente, M);
  y = parte("DESTINATÁRIO", c.destinatario, M + half);
  box(doc, M, y, W * 0.7, 20, "TOMADOR DO SERVIÇO", c.tomador?.nome ?? "");
  box(
    doc,
    M + W * 0.7,
    y,
    W * 0.3,
    20,
    "CNPJ / CPF DO TOMADOR",
    cnpjMask(c.tomador?.cpfCnpj),
  );
  y += 26;

  y = sectionTitle(doc, y, "INFORMAÇÕES DA CARGA");
  box(doc, M, y, W * 0.4, 20, "PRODUTO PREDOMINANTE", c.carga?.produtoPredominante ?? "");
  box(
    doc,
    M + W * 0.4,
    y,
    W * 0.2,
    20,
    "VALOR TOTAL DA CARGA",
    brl(c.valores?.valorCarga),
    { align: "right" },
  );
  box(doc, M + W * 0.6, y, W * 0.2, 20, "PESO BRUTO (KG)", qty(c.carga?.pesoBruto), {
    align: "right",
  });
  box(
    doc,
    M + W * 0.8,
    y,
    W * 0.2,
    20,
    "QTDE. VOLUMES",
    qty(c.carga?.quantidadeVolumes),
    { align: "right" },
  );
  y += 26;

  y = sectionTitle(doc, y, "COMPONENTES DO VALOR DA PRESTAÇÃO DO SERVIÇO");
  const q = W / 4;
  box(doc, M, y, q, 20, "FRETE PESO", brl(c.valores?.valorPrestacao), { align: "right" });
  box(doc, M + q, y, q, 20, "VALOR TOTAL DO SERVIÇO", brl(c.valores?.valorPrestacao), {
    align: "right",
    bold: true,
  });
  box(doc, M + 2 * q, y, q, 20, "VALOR A RECEBER", brl(c.valores?.valorReceber), {
    align: "right",
  });
  box(doc, M + 3 * q, y, q, 20, "VALOR DO ICMS", brl(c.valores?.valorIcms), {
    align: "right",
  });
  y += 26;

  y = sectionTitle(doc, y, "DOCUMENTOS ORIGINÁRIOS");
  box(doc, M, y, W * 0.15, 20, "TIPO DOC", "NF-e");
  box(
    doc,
    M + W * 0.15,
    y,
    W * 0.85,
    20,
    "CHAVE DE ACESSO DA NF-e",
    c.documentosOriginarios.map(chaveBlocks).join("   "),
    { size: 7.5 },
  );
  y += 26;
  y = sectionTitle(doc, y, "OBSERVAÇÕES");
  box(
    doc,
    M,
    y,
    W,
    40,
    "",
    "Documento gerado automaticamente para testes do projeto LogiDoc. Empresas e valores fictícios.",
    { size: 7 },
  );
}

async function render(name: string) {
  const sample = JSON.parse(await readFile(path.join(SAMPLES, `${name}.json`), "utf8"));
  const out = path.join(SAMPLES, `${name}.pdf`);
  const doc = new PDFDocument({
    size: "A4",
    margin: M,
    info: { Title: `${name} (fictício)`, Author: "LogiDoc" },
  });
  const stream = createWriteStream(out);
  doc.pipe(stream);
  if (sample.tipoDocumento === "danfe") await danfe(doc, sample.danfe);
  else await dacte(doc, sample.cte);
  watermark(doc);
  doc.end();
  await new Promise((r) => stream.on("finish", r));
  await copyFile(out, path.join(PUBLIC, `${name}.pdf`));
  console.log(`gerado ${path.relative(ROOT, out)}`);
}

await mkdir(PUBLIC, { recursive: true });
for (const name of ["danfe-01", "danfe-02", "cte-01"]) await render(name);
