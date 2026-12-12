import type { Status } from "../types";

const STAMPS: Record<Status, { text: string; tone: "tinta" | "erro" | "neutro" }> = {
  extraido: { text: "Conferido", tone: "tinta" },
  revisado: { text: "Revisado", tone: "tinta" },
  revisar: { text: "Revisar", tone: "erro" },
  erro: { text: "Falhou", tone: "erro" },
  processando: { text: "Lendo", tone: "neutro" },
};

const TONE = {
  tinta: "text-tinta border-tinta",
  erro: "text-erro border-erro",
  neutro: "text-asfalto-3 border-asfalto-3",
};

/**
 * Status em forma de carimbo de tinta, como os de conferência usados no
 * pátio. Na versão grande, a chave `key` do pai faz o carimbo "bater" de
 * novo quando o status muda.
 */
export function Stamp({ status, size = "sm" }: { status: Status; size?: "sm" | "lg" }) {
  const s = STAMPS[status];
  const big = size === "lg";
  return (
    <span
      role="status"
      aria-label={`Situação: ${s.text}`}
      className={[
        "inline-flex select-none items-center justify-center uppercase",
        "font-bold [font-stretch:75%]",
        TONE[s.tone],
        big
          ? "stamp-in [filter:url(#tinta)] -rotate-6 rounded-md border-[3px] px-4 py-1.5 text-2xl tracking-[0.18em] outline outline-2 outline-offset-[3px] outline-current opacity-90"
          : "[filter:url(#tinta-leve)] -rotate-2 rounded-sm border-2 px-1.5 py-px text-[0.72rem] tracking-[0.14em]",
      ].join(" ")}
    >
      {s.text}
    </span>
  );
}

/** Filtro SVG que dá textura de tinta irregular ao carimbo. Renderizar uma vez. */
export function StampFilter() {
  return (
    <svg width="0" height="0" aria-hidden className="absolute">
      <filter id="tinta">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" />
        <feComposite in="SourceGraphic" operator="in" />
      </filter>
      <filter id="tinta-leve">
        <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="7" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.7 1.15" />
        <feComposite in="SourceGraphic" operator="in" />
      </filter>
    </svg>
  );
}
