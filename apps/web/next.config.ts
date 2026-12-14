import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@facila/shared"],
  // open-nfse puxa xmllint-wasm (validação XSD) e pdfkit/fontkit (DANFSe/DANFE),
  // undici e xml-crypto/xmldom são nativos server-side para NF-e SEFAZ mTLS.
  serverExternalPackages: [
    "open-nfse",
    "xmllint-wasm",
    "pdfkit",
    "fontkit",
    "undici",
    "xml-crypto",
    "@xmldom/xmldom",
    "@signpdf/signpdf",
    "@signpdf/placeholder-pdf-lib",
    "@signpdf/signer-p12",
  ],
  experimental: {
    authInterrupts: true,
    taint: true,
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
