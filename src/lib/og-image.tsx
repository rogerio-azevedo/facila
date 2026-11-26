import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { SYMBOL_PATH, WORDMARK_PATH } from "@/components/brand/facila-logo";

export const OG_SIZE = { width: 1200, height: 630 } as const;

const FONTS_DIR = join(process.cwd(), "src/assets/fonts");

const fontsPromise = Promise.all([
  readFile(join(FONTS_DIR, "Geist-Regular.ttf")),
  readFile(join(FONTS_DIR, "Geist-SemiBold.ttf")),
  readFile(join(FONTS_DIR, "Geist-Bold.ttf")),
  readFile(join(FONTS_DIR, "InstrumentSerif-Italic.ttf")),
]);

const MINI_ROWS = [
  { initials: "AC", name: "Atlas Consultoria", value: "R$ 2.400" },
  { initials: "N7", name: "Nuvem Sete Tec.", value: "R$ 3.150" },
  { initials: "OM", name: "Órbita Marketing", value: "R$ 2.750" },
] as const;

const PILLS = ["Sem treinamento", "Lote em 1 clique", "NFS-e Nacional"] as const;

/**
 * Gera a imagem Open Graph / Twitter Card (1200×630 PNG) da Facila.
 * Paleta sincronizada com `src/app/globals.css` (Satori não lê CSS vars).
 */
export async function renderFacilaOgImage() {
  const [geistRegular, geistSemiBold, geistBold, instrumentItalic] = await fontsPromise;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          overflow: "hidden",
          backgroundColor: "#000f1f",
          fontFamily: "Geist",
          color: "#ffffff",
          padding: "56px 64px",
        }}
      >
        {/* Fundo luminoso full-bleed compatível com Satori */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(125deg, #000f1f 0%, #042142 48%, #021830 78%, #000f1f 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "radial-gradient(circle, rgba(25, 118, 210, 0.28) 0%, rgba(100, 181, 255, 0.08) 42%, rgba(0, 15, 31, 0) 72%)",
          }}
        />

        {/* Grade arquitetônica sutil */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />

        {/* Conteúdo principal em 2 colunas */}
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "48px",
          }}
        >
          {/* Coluna esquerda: marca + headline + chips */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              width: "600px",
              height: "100%",
            }}
          >
            {/* Logo oficial branco */}
            <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
              <svg width="164" height="50" viewBox="0 0 910 278">
                <rect width="278" height="278" rx="52" fill="#ffffff" />
                <g transform="translate(47.19, 26.06) scale(0.812518)">
                  <path d={SYMBOL_PATH} fill="#003366" />
                </g>
                <g transform="translate(56, 0)">
                  <path d={WORDMARK_PATH} fill="#ffffff" />
                </g>
              </svg>
            </div>

            {/* Headline editorial */}
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  fontSize: "66px",
                  fontWeight: 600,
                  lineHeight: 1.03,
                  letterSpacing: "-0.04em",
                }}
              >
                <span>Todas as notas</span>
                <span>do mês.</span>
                <div style={{ display: "flex", alignItems: "baseline", gap: "16px" }}>
                  <span>Em um</span>
                  <span
                    style={{
                      fontFamily: "Instrument Serif",
                      fontStyle: "italic",
                      fontWeight: 400,
                      fontSize: "84px",
                      lineHeight: 0.95,
                      letterSpacing: "-0.02em",
                      color: "#5eead4",
                    }}
                  >
                    clique.
                  </span>
                </div>
              </div>

              <div
                style={{
                  fontSize: "22px",
                  fontWeight: 400,
                  lineHeight: 1.4,
                  color: "rgba(255, 255, 255, 0.72)",
                  maxWidth: "560px",
                }}
              >
                Contratos recorrentes, faturamento em lote com emissão automática de NFS-e e
                financeiro sem complicação.
              </div>
            </div>

            {/* Chips inferiores */}
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              {PILLS.map((label) => (
                <div
                  key={label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "10px 18px",
                    borderRadius: "9999px",
                    backgroundColor: "rgba(255, 255, 255, 0.07)",
                    border: "1px solid rgba(255, 255, 255, 0.14)",
                    fontSize: "16px",
                    fontWeight: 600,
                    color: "#e9f2fb",
                  }}
                >
                  <div
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "9999px",
                      backgroundColor: "#5eead4",
                    }}
                  />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Coluna direita: card vivo do produto */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              position: "relative",
              width: "436px",
            }}
          >
            {/* Card branco principal */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                width: "100%",
                borderRadius: "28px",
                backgroundColor: "#ffffff",
                color: "#1d2732",
                padding: "28px",
                boxShadow: "0 36px 90px rgba(0, 15, 31, 0.65)",
                border: "1px solid rgba(255, 255, 255, 0.25)",
              }}
            >
              {/* Cabeçalho do card */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: "20px", fontWeight: 700, color: "#003366" }}>
                    Faturamento em lote
                  </span>
                  <span style={{ fontSize: "14px", color: "#647383", marginTop: "2px" }}>
                    48 contratos recorrentes
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    backgroundColor: "#00897b",
                    color: "#ffffff",
                    borderRadius: "9999px",
                    padding: "8px 14px",
                    fontSize: "13px",
                    fontWeight: 700,
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M5 13l4 4L19 7"
                      stroke="#ffffff"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>Concluído</span>
                </div>
              </div>

              {/* KPIs */}
              <div style={{ display: "flex", gap: "12px", marginTop: "22px" }}>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    flex: 1,
                    backgroundColor: "#f7f9fb",
                    border: "1px solid #dfe5eb",
                    borderRadius: "16px",
                    padding: "14px 16px",
                  }}
                >
                  <span style={{ fontSize: "12px", color: "#647383" }}>NFS-e autorizadas</span>
                  <span
                    style={{
                      fontSize: "26px",
                      fontWeight: 700,
                      color: "#1976d2",
                      marginTop: "4px",
                    }}
                  >
                    48/48
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    flex: 1,
                    backgroundColor: "#f7f9fb",
                    border: "1px solid #dfe5eb",
                    borderRadius: "16px",
                    padding: "14px 16px",
                  }}
                >
                  <span style={{ fontSize: "12px", color: "#647383" }}>Valor faturado</span>
                  <span
                    style={{
                      fontSize: "26px",
                      fontWeight: 700,
                      color: "#003366",
                      marginTop: "4px",
                    }}
                  >
                    R$ 84.320
                  </span>
                </div>
              </div>

              {/* Barra de progresso 100% */}
              <div
                style={{
                  display: "flex",
                  width: "100%",
                  height: "8px",
                  borderRadius: "9999px",
                  backgroundImage: "linear-gradient(90deg, #1976d2 0%, #64b5ff 50%, #00897b 100%)",
                  marginTop: "18px",
                }}
              />

              {/* Lista de notas */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  marginTop: "18px",
                  borderRadius: "16px",
                  border: "1px solid #dfe5eb",
                  overflow: "hidden",
                }}
              >
                {MINI_ROWS.map((row, index) => (
                  <div
                    key={row.name}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "12px 14px",
                      backgroundColor: "rgba(230, 244, 241, 0.45)",
                      borderTop: index > 0 ? "1px solid #dfe5eb" : "none",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "32px",
                          height: "32px",
                          borderRadius: "9999px",
                          backgroundColor: "#e9f2fb",
                          color: "#003366",
                          fontSize: "12px",
                          fontWeight: 700,
                        }}
                      >
                        {row.initials}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column" }}>
                        <span style={{ fontSize: "14px", fontWeight: 600, color: "#1d2732" }}>
                          {row.name}
                        </span>
                        <span style={{ fontSize: "12px", color: "#647383" }}>{row.value}</span>
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        borderRadius: "9999px",
                        backgroundColor: "#e6f4f1",
                        color: "#00897b",
                        padding: "5px 10px",
                        fontSize: "12px",
                        fontWeight: 600,
                      }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M5 13l4 4L19 7"
                          stroke="#00897b"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>Autorizada</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Selo inferior de domínio */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginTop: "18px",
                padding: "0 8px",
                fontSize: "16px",
                color: "rgba(255, 255, 255, 0.55)",
              }}
            >
              <span>Contas a receber automático</span>
              <span style={{ fontWeight: 600, color: "#64b5ff" }}>facila.com.br</span>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Geist", data: geistRegular, style: "normal", weight: 400 },
        { name: "Geist", data: geistSemiBold, style: "normal", weight: 600 },
        { name: "Geist", data: geistBold, style: "normal", weight: 700 },
        { name: "Instrument Serif", data: instrumentItalic, style: "italic", weight: 400 },
      ],
    },
  );
}
