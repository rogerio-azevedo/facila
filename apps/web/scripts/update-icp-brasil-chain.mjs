/**
 * Baixa o pacote oficial público da cadeia de certificados ICP-Brasil diretamente do ITI
 * (Instituto Nacional de Tecnologia da Informação) e gera `src/server/nfe/certs/icp-brasil-chain.pem`.
 */
import { X509Certificate } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.resolve(__dirname, "../src/server/nfe/certs/icp-brasil-chain.pem");

const ITI_URLS = [
  "https://acraiz.icpbrasil.gov.br/credenciadas/CertificadosAC-ICP-Brasil/ACcompactado.zip",
  "http://acraiz.icpbrasil.gov.br/credenciadas/CertificadosAC-ICP-Brasil/ACcompactado.zip",
];

function derToPem(der) {
  const b64 = Buffer.from(der).toString("base64");
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN CERTIFICATE-----\n${lines.join("\n")}\n-----END CERTIFICATE-----`;
}

async function fetchItiZip() {
  let lastError = null;
  for (const url of ITI_URLS) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (res.ok) {
        return Buffer.from(await res.arrayBuffer());
      }
      lastError = new Error(`HTTP ${res.status} em ${url}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error("Não foi possível baixar ACcompactado.zip do ITI.");
}

async function main() {
  const zipBuf = await fetchItiZip();
  const zip = await JSZip.loadAsync(zipBuf);
  const pems = new Map();

  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (!/\.(crt|cer|pem)$/i.test(name)) continue;

    const raw = await entry.async("nodebuffer");
    const asText = raw.toString("utf8");
    const candidatePem = asText.includes("-----BEGIN CERTIFICATE-----")
      ? asText.trim()
      : derToPem(raw);

    try {
      const cert = new X509Certificate(candidatePem);
      pems.set(cert.fingerprint256, cert.toString().trim());
    } catch {
      // ignora arquivos não-X509
    }
  }

  if (pems.size === 0) {
    throw new Error("Nenhum certificado X.509 válido encontrado no pacote ITI.");
  }

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  const header = `# Cadeia oficial ICP-Brasil (ITI) — ${pems.size} certificados\n# Atualizado em ${new Date().toISOString()}\n`;
  await fs.writeFile(OUTPUT_PATH, `${header}${[...pems.values()].join("\n")}\n`, "utf8");
  console.log(`Gerado ${OUTPUT_PATH} com ${pems.size} certificados ICP-Brasil.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
