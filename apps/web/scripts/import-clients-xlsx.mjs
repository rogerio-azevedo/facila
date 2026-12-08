import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import postgres from "postgres";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PLACEHOLDER_VALUES = new Set(["x", "-", "--", "n/a", "na", "nao tem", "não tem", "sem"]);
const FETCH_TIMEOUT_MS = 10_000;

function parseArgs(argv) {
  const args = {
    company: null,
    file: null,
    sheet: null,
    apply: false,
    enrich: true,
    updateExisting: false,
    delayMs: 350,
    reportOut: null,
  };

  for (const arg of argv) {
    if (arg === "--apply") {
      args.apply = true;
    } else if (arg === "--dry-run") {
      args.apply = false;
    } else if (arg === "--no-enrich") {
      args.enrich = false;
    } else if (arg === "--enrich") {
      args.enrich = true;
    } else if (arg === "--update-existing") {
      args.updateExisting = true;
    } else if (arg.startsWith("--company=")) {
      args.company = arg.slice("--company=".length).trim();
    } else if (arg.startsWith("--file=")) {
      args.file = arg.slice("--file=".length).trim();
    } else if (arg.startsWith("--sheet=")) {
      args.sheet = arg.slice("--sheet=".length).trim();
    } else if (arg.startsWith("--delay-ms=")) {
      const parsed = Number(arg.slice("--delay-ms=".length));
      if (Number.isFinite(parsed) && parsed >= 0) args.delayMs = parsed;
    } else if (arg.startsWith("--report=")) {
      args.reportOut = arg.slice("--report=".length).trim();
    } else if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    } else {
      console.error(`Argumento desconhecido: ${arg}`);
      printUsage();
      process.exit(1);
    }
  }

  return args;
}

function printUsage() {
  console.log(`
Uso:
  node --env-file=.env scripts/import-clients-xlsx.mjs \\
    --company=<slug-da-empresa> \\
    --file="<caminho-do-xlsx>" \\
    [--sheet="<nome-da-aba>"] \\
    [--no-enrich] \\
    [--update-existing] \\
    [--delay-ms=350] \\
    [--report="<arquivo.json>"] \\
    [--apply]

Notas:
  - Por padrão executa em modo --dry-run (não grava no banco).
  - Passe --apply para gravar os clientes (e endereços enriquecidos) no banco.
  - Por padrão consulta BrasilAPI (com fallback Open CNPJá + ViaCEP) para
    preencher razão social, nome fantasia, telefone e endereço com código IBGE.
    Use --no-enrich para importar apenas os dados da planilha.
`);
}

function digitsOnly(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function cleanText(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizeHeader(value) {
  return cleanText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeNameKey(value) {
  return cleanText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function isPlaceholder(value) {
  const cleaned = cleanText(value).toLowerCase();
  return !cleaned || PLACEHOLDER_VALUES.has(cleaned);
}

function isValidCnpj(cnpj) {
  if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;
  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(cnpj[i]) * weights1[i];
  let check = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (check !== Number(cnpj[12])) return false;
  sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(cnpj[i]) * weights2[i];
  check = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  return check === Number(cnpj[13]);
}

function formatCnpj(cnpj) {
  const d = digitsOnly(cnpj);
  if (d.length !== 14) return d;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function extractEmails(raw) {
  if (isPlaceholder(raw)) return [];
  const parts = String(raw)
    .split(/[,;\n\r\t]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  const unique = [];
  const seen = new Set();
  for (const part of parts) {
    if (EMAIL_REGEX.test(part) && !seen.has(part)) {
      seen.add(part);
      unique.push(part);
    }
  }
  return unique;
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function decodeXmlEntities(text) {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function parseXmlAttributes(attrText) {
  const attrs = {};
  const regex = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let match;
  while ((match = regex.exec(attrText)) !== null) {
    attrs[match[1]] = decodeXmlEntities(match[2]);
  }
  return attrs;
}

function colRefToIndex(ref) {
  const match = /^([A-Z]+)/.exec(ref);
  if (!match) return 0;
  let idx = 0;
  for (const ch of match[1]) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx - 1;
}

async function readXlsxRows(filePath, targetSheetName) {
  const buffer = await fs.readFile(filePath);
  const zip = await JSZip.loadAsync(buffer);

  const workbookXml = await zip.file("xl/workbook.xml")?.async("string");
  if (!workbookXml) {
    throw new Error("Arquivo XLSX inválido: xl/workbook.xml não encontrado.");
  }

  const relsXml = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  const relTargetById = new Map();
  if (relsXml) {
    const relRegex = /<Relationship\s+([^/>]+?)\/?>/g;
    let relMatch;
    while ((relMatch = relRegex.exec(relsXml)) !== null) {
      const attrs = parseXmlAttributes(relMatch[1]);
      if (attrs.Id && attrs.Target) {
        relTargetById.set(attrs.Id, attrs.Target.replace(/^\/+/, ""));
      }
    }
  }

  const sheets = [];
  const sheetRegex = /<sheet\s+([^/>]+?)\/?>/g;
  let sheetMatch;
  while ((sheetMatch = sheetRegex.exec(workbookXml)) !== null) {
    const attrs = parseXmlAttributes(sheetMatch[1]);
    const rId = attrs["r:id"];
    const target = rId ? relTargetById.get(rId) : null;
    sheets.push({
      name: attrs.name ?? "",
      path: target ? (target.startsWith("xl/") ? target : `xl/${target}`) : "xl/worksheets/sheet1.xml",
    });
  }

  if (sheets.length === 0) {
    throw new Error("Nenhuma aba encontrada no arquivo XLSX.");
  }

  const selectedSheet = targetSheetName
    ? sheets.find((s) => s.name.toLowerCase() === targetSheetName.toLowerCase())
    : sheets[0];

  if (!selectedSheet) {
    throw new Error(
      `Aba "${targetSheetName}" não encontrada. Abas disponíveis: ${sheets.map((s) => s.name).join(", ")}`,
    );
  }

  const sharedStrings = [];
  const sharedStringsXml = await zip.file("xl/sharedStrings.xml")?.async("string");
  if (sharedStringsXml) {
    const siRegex = /<si[^>]*>([\s\S]*?)<\/si>/g;
    let siMatch;
    while ((siMatch = siRegex.exec(sharedStringsXml)) !== null) {
      const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
      let tMatch;
      let text = "";
      while ((tMatch = tRegex.exec(siMatch[1])) !== null) {
        text += decodeXmlEntities(tMatch[1]);
      }
      sharedStrings.push(text);
    }
  }

  const sheetXml = await zip.file(selectedSheet.path)?.async("string");
  if (!sheetXml) {
    throw new Error(`XML da aba "${selectedSheet.name}" (${selectedSheet.path}) não encontrado.`);
  }

  const rows = [];
  const rowRegex = /<row\s+([^>]+)>([\s\S]*?)<\/row>/g;
  let rowMatch;
  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowAttrs = parseXmlAttributes(rowMatch[1]);
    const rowNumber = Number(rowAttrs.r);
    const cells = new Map();

    const cellRegex = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch;
    while ((cellMatch = cellRegex.exec(rowMatch[2])) !== null) {
      const cAttrs = parseXmlAttributes(cellMatch[1]);
      const inner = cellMatch[2] ?? "";
      const colIdx = colRefToIndex(cAttrs.r ?? "A1");
      const cellType = cAttrs.t ?? "";

      let value = "";
      if (cellType === "s") {
        const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        if (vMatch) {
          value = sharedStrings[Number(vMatch[1])] ?? "";
        }
      } else if (cellType === "inlineStr") {
        const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tMatch;
        while ((tMatch = tRegex.exec(inner)) !== null) {
          value += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        if (vMatch) {
          value = decodeXmlEntities(vMatch[1]);
        }
      }

      if (value.trim() !== "") {
        cells.set(colIdx, value.trim());
      }
    }

    if (cells.size > 0) {
      const maxCol = Math.max(...cells.keys());
      const values = Array.from({ length: maxCol + 1 }, (_, i) => cells.get(i) ?? "");
      rows.push({ rowNumber, values });
    }
  }

  return { sheetName: selectedSheet.name, rows };
}

function detectColumns(headerRow) {
  const normalized = headerRow.map(normalizeHeader);

  const findIndex = (predicates, fallback) => {
    for (const pred of predicates) {
      const idx = normalized.findIndex(pred);
      if (idx !== -1) return idx;
    }
    return fallback;
  };

  return {
    name: findIndex([(h) => h.includes("cliente"), (h) => h === "nome"], 0),
    cnpj: findIndex([(h) => h.includes("cnpj"), (h) => h.includes("documento")], 1),
    condEmail: findIndex([(h) => h.includes("mail") && h.includes("condom")], 2),
    sindico: findIndex([(h) => h === "sindico" || (h.includes("sindico") && !h.includes("mail"))], 3),
    sindicoEmail: findIndex([(h) => h.includes("mail") && h.includes("sindico")], 4),
    administradora: findIndex([(h) => h.includes("admin")], 5),
    billingEmail: findIndex([(h) => h.includes("mail") && h.includes("cobr")], 6),
  };
}

function parseSpreadsheetRecords(rows) {
  if (rows.length < 2) {
    throw new Error("A planilha não possui linhas de dados além do cabeçalho.");
  }

  const cols = detectColumns(rows[0].values);
  const rawRecords = [];

  for (const row of rows.slice(1)) {
    const get = (idx) => (idx >= 0 ? cleanText(row.values[idx] ?? "") : "");

    const name = get(cols.name);
    const rawDocument = get(cols.cnpj);
    const document = digitsOnly(rawDocument);

    if (!name && !document) continue;

    const rawCondEmail = get(cols.condEmail);
    const rawSindico = get(cols.sindico);
    const rawSindicoEmail = get(cols.sindicoEmail);
    const rawAdmin = get(cols.administradora);
    const rawBillingEmail = get(cols.billingEmail);

    const condEmails = extractEmails(rawCondEmail);
    const sindicoEmails = extractEmails(rawSindicoEmail);
    const billingEmails = extractEmails(rawBillingEmail);

    const notes = [];
    // Trata linhas com colunas deslocadas (ex.: e-mails de cobrança salvos em Administradora)
    const adminEmails = extractEmails(rawAdmin);
    if (adminEmails.length > 0 && billingEmails.length === 0) {
      billingEmails.push(...adminEmails);
      notes.push(`E-mails deslocados na coluna Administradora movidos para cobrança (${adminEmails.join(", ")})`);
    }
    if (!isPlaceholder(rawCondEmail) && condEmails.length === 0) {
      notes.push(`Valor não-email ignorado na coluna e-mail condomínio: "${rawCondEmail}"`);
    }

    rawRecords.push({
      rowNumbers: [row.rowNumber],
      name,
      rawDocument,
      document,
      isValidDocument: isValidCnpj(document),
      condEmails,
      sindicoEmails,
      billingEmails,
      sindico: isPlaceholder(rawSindico) ? "" : rawSindico,
      administradora: adminEmails.length > 0 || isPlaceholder(rawAdmin) ? "" : rawAdmin,
      notes,
    });
  }

  // Separa registros válidos por CNPJ e trata duplicatas / linhas com CNPJ digitado errado
  const validByCnpj = new Map();
  const invalidRecords = [];
  const mergeLog = [];

  for (const rec of rawRecords) {
    if (!rec.isValidDocument) {
      invalidRecords.push(rec);
      continue;
    }

    const existing = validByCnpj.get(rec.document);
    if (!existing) {
      validByCnpj.set(rec.document, rec);
      continue;
    }

    mergeInto(existing, rec);
    mergeLog.push(
      `Linha ${rec.rowNumbers[0]} ("${rec.name}") mesclada com linha ${existing.rowNumbers[0]} ("${existing.name}") pelo mesmo CNPJ ${formatCnpj(rec.document)}.`,
    );
  }

  const validList = Array.from(validByCnpj.values());
  const skippedInvalid = [];

  for (const inv of invalidRecords) {
    const invKey = normalizeNameKey(inv.name);
    let bestMatch = null;
    let bestDist = Infinity;

    for (const candidate of validList) {
      const candKey = normalizeNameKey(candidate.name);
      if (!invKey || !candKey) continue;
      const dist = levenshtein(invKey, candKey);
      const maxAllowed = Math.min(2, Math.floor(Math.min(invKey.length, candKey.length) / 5));
      if (dist <= maxAllowed && dist < bestDist) {
        bestDist = dist;
        bestMatch = candidate;
      }
    }

    if (bestMatch) {
      mergeInto(bestMatch, inv);
      // Prefere o nome mais bem escrito (se o válido tinha capitalização mista e o inválido era o oficial, preserva o mais legível)
      if (bestMatch.name.length < inv.name.length && inv.name.toUpperCase() === inv.name) {
        bestMatch.name = inv.name;
      }
      mergeLog.push(
        `Linha ${inv.rowNumbers[0]} ("${inv.name}", CNPJ inválido "${inv.rawDocument}") mesclada com linha ${bestMatch.rowNumbers[0]} ("${bestMatch.name}", CNPJ válido ${formatCnpj(bestMatch.document)}).`,
      );
    } else {
      skippedInvalid.push(inv);
    }
  }

  // Finaliza e-mails conforme regra do Facila (src/lib/billing-comms.ts):
  // - billing_emails + financial_email têm prioridade na régua de cobrança
  // - email geral é fallback quando financial_email e billing_emails estão vazios
  const prepared = validList.map((rec) => {
    const condEmail = rec.condEmails[0] ?? null;
    const sindicoEmail = rec.sindicoEmails[0] ?? null;
    const billingUnique = dedupeLower(rec.billingEmails).slice(0, 11);

    let financialEmail = null;
    let billingEmails = [];
    if (billingUnique.length > 0) {
      financialEmail = billingUnique[0];
      billingEmails = billingUnique.slice(1, 11);
    }

    const primaryEmail = condEmail ?? sindicoEmail ?? financialEmail ?? null;
    const extraInfoNotes = [...rec.notes];
    if (condEmail && sindicoEmail && condEmail !== sindicoEmail && billingUnique.length === 0) {
      extraInfoNotes.push(
        `E-mail secundário do síndico não sobrescreveu o e-mail principal: ${sindicoEmail}`,
      );
    }

    return {
      rowNumbers: rec.rowNumbers,
      name: rec.name,
      document: rec.document,
      primaryEmail,
      financialEmail,
      billingEmails,
      sindico: rec.sindico,
      administradora: rec.administradora,
      notes: extraInfoNotes,
    };
  });

  return { prepared, skippedInvalid, mergeLog, totalRawRows: rawRecords.length };
}

function dedupeLower(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const lower = String(item).trim().toLowerCase();
    if (lower && !seen.has(lower)) {
      seen.add(lower);
      out.push(lower);
    }
  }
  return out;
}

function mergeInto(target, source) {
  target.rowNumbers.push(...source.rowNumbers);
  target.condEmails = dedupeLower([...target.condEmails, ...source.condEmails]);
  target.sindicoEmails = dedupeLower([...target.sindicoEmails, ...source.sindicoEmails]);
  target.billingEmails = dedupeLower([...target.billingEmails, ...source.billingEmails]);
  if (!target.sindico && source.sindico) target.sindico = source.sindico;
  if (!target.administradora && source.administradora) target.administradora = source.administradora;
  target.notes.push(...source.notes);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatStreetType(type, street) {
  const cleanType = cleanText(type);
  const cleanStreet = cleanText(street);
  if (!cleanStreet) return "";
  if (!cleanType) return cleanStreet;
  if (cleanStreet.toUpperCase().startsWith(cleanType.toUpperCase())) {
    return cleanStreet;
  }
  return `${cleanType} ${cleanStreet}`;
}

async function fetchJsonWithRetry(url, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "Facila/1.0" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (response.status === 429 && attempt < maxRetries) {
        const retryAfter = Number(response.headers.get("retry-after"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * (attempt + 1);
        await sleep(Math.min(waitMs, 8000));
        continue;
      }

      if (!response.ok) {
        return { ok: false, status: response.status, data: null };
      }

      const data = await response.json();
      return { ok: true, status: response.status, data };
    } catch (error) {
      if (attempt < maxRetries) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      return { ok: false, status: 0, data: null, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return { ok: false, status: 0, data: null };
}

async function lookupBrasilApi(cnpj) {
  const res = await fetchJsonWithRetry(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`);
  if (!res.ok || !res.data) return null;

  const data = res.data;
  const legalName = cleanText(data.razao_social);
  if (!legalName) return null;

  return {
    source: "brasilapi",
    legalName,
    tradeName: cleanText(data.nome_fantasia),
    statusText: cleanText(data.descricao_situacao_cadastral) || "ATIVA",
    email: extractEmails(data.email)[0] ?? null,
    phone: digitsOnly(data.ddd_telefone_1 || data.ddd_telefone_2 || "") || null,
    isMei: Boolean(data.opcao_pelo_mei),
    isSimples: Boolean(data.opcao_pelo_simples),
    ibgeCode: digitsOnly(data.codigo_municipio_ibge ?? ""),
    street: formatStreetType(data.descricao_tipo_de_logradouro, data.logradouro),
    number: cleanText(data.numero),
    complement: cleanText(data.complemento),
    neighborhood: cleanText(data.bairro),
    city: cleanText(data.municipio),
    state: cleanText(data.uf).toUpperCase(),
    postalCode: digitsOnly(data.cep ?? ""),
  };
}

async function lookupCnpja(cnpj) {
  const res = await fetchJsonWithRetry(`https://open.cnpja.com/office/${cnpj}`, 1);
  if (!res.ok || !res.data) return null;

  const data = res.data;
  const legalName = cleanText(data.company?.name);
  if (!legalName) return null;

  const firstPhone = data.phones?.[0];
  const phoneDigits = firstPhone ? digitsOnly(`${firstPhone.area ?? ""}${firstPhone.number ?? ""}`) : "";

  return {
    source: "cnpja",
    legalName,
    tradeName: cleanText(data.alias),
    statusText: cleanText(data.status?.text) || "Ativa",
    email: extractEmails(data.emails?.[0]?.address)[0] ?? null,
    phone: phoneDigits || null,
    isMei: Boolean(data.company?.simei?.optant),
    isSimples: Boolean(data.company?.simples?.optant),
    ibgeCode: digitsOnly(data.address?.municipality ?? ""),
    street: cleanText(data.address?.street),
    number: cleanText(data.address?.number),
    complement: cleanText(data.address?.details),
    neighborhood: cleanText(data.address?.district),
    city: cleanText(data.address?.city),
    state: cleanText(data.address?.state).toUpperCase(),
    postalCode: digitsOnly(data.address?.zip ?? ""),
  };
}

async function lookupViaCep(cep) {
  const digits = digitsOnly(cep);
  if (digits.length !== 8) return null;
  const res = await fetchJsonWithRetry(`https://viacep.com.br/ws/${digits}/json/`, 1);
  if (!res.ok || !res.data || res.data.erro) return null;
  return {
    street: cleanText(res.data.logradouro),
    neighborhood: cleanText(res.data.bairro),
    city: cleanText(res.data.localidade),
    state: cleanText(res.data.uf).toUpperCase(),
    ibgeCode: digitsOnly(res.data.ibge ?? ""),
  };
}

function normalizeCityKey(name, uf) {
  const cleanName = cleanText(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${cleanName}|${cleanText(uf).toUpperCase()}`;
}

async function loadMunicipalityIndex(sql) {
  const rows = await sql`SELECT ibge_code, name, uf FROM municipalities`;
  const byIbge = new Map();
  const byNameUf = new Map();
  for (const row of rows) {
    byIbge.set(row.ibge_code, row);
    byNameUf.set(normalizeCityKey(row.name, row.uf), row);
  }
  return { byIbge, byNameUf };
}

async function enrichClient(record, municipalityIndex) {
  let profile = await lookupBrasilApi(record.document);
  if (!profile) {
    profile = await lookupCnpja(record.document);
  }
  if (!profile) {
    return {
      source: null,
      legalName: record.name,
      tradeName: null,
      phone: null,
      taxRegime: null,
      email: record.primaryEmail,
      address: null,
      statusText: null,
    };
  }

  let street = profile.street;
  let number = profile.number || "S/N";
  let complement = profile.complement || null;
  let neighborhood = profile.neighborhood;
  let city = profile.city;
  let state = profile.state;
  let postalCode = profile.postalCode;
  let ibgeCode = profile.ibgeCode;

  // Fallback no ViaCEP se faltar logradouro, bairro ou código IBGE
  if (postalCode.length === 8 && (!street || !neighborhood || ibgeCode.length !== 7)) {
    const cepData = await lookupViaCep(postalCode);
    if (cepData) {
      street = street || cepData.street;
      neighborhood = neighborhood || cepData.neighborhood;
      city = city || cepData.city;
      state = state || cepData.state;
      if (ibgeCode.length !== 7 && cepData.ibgeCode.length === 7) {
        ibgeCode = cepData.ibgeCode;
      }
    }
  }

  let municipality = ibgeCode.length === 7 ? municipalityIndex.byIbge.get(ibgeCode) : null;
  if (!municipality && city && state) {
    municipality = municipalityIndex.byNameUf.get(normalizeCityKey(city, state)) ?? null;
  }

  const resolvedCity = municipality?.name ?? city;
  const resolvedState = municipality?.uf ?? state;
  const resolvedIbge = municipality?.ibge_code ?? (ibgeCode.length === 7 ? ibgeCode : null);

  const hasValidAddress =
    Boolean(street) &&
    Boolean(number) &&
    Boolean(neighborhood) &&
    Boolean(resolvedCity) &&
    resolvedState.length === 2 &&
    postalCode.length === 8;

  // Só define tax_regime automaticamente para MEI/Simples; condomínios e demais ficam null para revisão fiscal
  const taxRegime = profile.isMei ? "mei" : profile.isSimples ? "simples_nacional" : null;

  const tradeName =
    profile.tradeName ||
    (record.name.toUpperCase() !== profile.legalName.toUpperCase() ? record.name : null);

  return {
    source: profile.source,
    legalName: profile.legalName,
    tradeName,
    phone: profile.phone,
    taxRegime,
    email: record.primaryEmail ?? profile.email ?? null,
    statusText: profile.statusText,
    address: hasValidAddress
      ? {
          street: street.slice(0, 200),
          number: number.slice(0, 20),
          complement: complement ? complement.slice(0, 100) : null,
          neighborhood: neighborhood.slice(0, 100),
          city: resolvedCity.slice(0, 100),
          state: resolvedState.slice(0, 2).toUpperCase(),
          postalCode,
          codMunicipioIbge: resolvedIbge,
        }
      : null,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.company || !args.file) {
    console.error("Os argumentos --company e --file são obrigatórios.");
    printUsage();
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL não definida. Execute com: node --env-file=.env scripts/import-clients-xlsx.mjs ...");
    process.exit(1);
  }

  const resolvedFile = path.resolve(args.file);
  const { sheetName, rows } = await readXlsxRows(resolvedFile, args.sheet);
  const { prepared, skippedInvalid, mergeLog, totalRawRows } = parseSpreadsheetRecords(rows);

  const sql = postgres(databaseUrl, { max: 1 });

  try {
    const [company] = await sql`
      SELECT id, name, slug
      FROM companies
      WHERE slug = ${args.company}
      LIMIT 1
    `;

    if (!company) {
      console.error(`Empresa não encontrada para o slug "${args.company}".`);
      process.exit(1);
    }

    const existingClients = await sql`
      SELECT id, document, name
      FROM clients
      WHERE company_id = ${company.id}
    `;
    const existingByDoc = new Map(existingClients.map((c) => [c.document, c]));

    const municipalityIndex = args.enrich ? await loadMunicipalityIndex(sql) : { byIbge: new Map(), byNameUf: new Map() };

    console.log("==================================================================");
    console.log(`Modo:          ${args.apply ? "APPLY (GRAVAÇÃO NO BANCO)" : "DRY-RUN (SIMULAÇÃO)"}`);
    console.log(`Empresa:       ${company.name} (${company.slug}) [${company.id}]`);
    console.log(`Planilha:      ${resolvedFile}`);
    console.log(`Aba:           ${sheetName}`);
    console.log(`Enriquecer:    ${args.enrich ? "Sim (BrasilAPI + fallback Open CNPJá / ViaCEP)" : "Não (apenas planilha)"}`);
    console.log(`Linhas lidas:  ${totalRawRows} -> ${prepared.length} cliente(s) único(s) com CNPJ válido`);
    console.log(`Já no banco:   ${existingClients.length} cliente(s) cadastrado(s) nesta empresa`);
    console.log("==================================================================\n");

    if (mergeLog.length > 0) {
      console.log("Ajustes / mesclagens automáticas na planilha:");
      for (const line of mergeLog) {
        console.log(`  - ${line}`);
      }
      console.log("");
    }

    if (skippedInvalid.length > 0) {
      console.log(`Ignorados por CNPJ inválido (${skippedInvalid.length}):`);
      for (const item of skippedInvalid) {
        console.log(`  - Linha ${item.rowNumbers.join(",")}: ${item.name} | CNPJ: "${item.rawDocument}"`);
      }
      console.log("");
    }

    const reportItems = [];
    let insertedClients = 0;
    let updatedClients = 0;
    let skippedExisting = 0;
    let insertedAddresses = 0;
    let enrichedCount = 0;
    let missingAddressCount = 0;
    let failedEnrichCount = 0;

    for (let i = 0; i < prepared.length; i++) {
      const rec = prepared[i];
      const alreadyExists = existingByDoc.get(rec.document);

      if (alreadyExists && !args.updateExisting) {
        skippedExisting++;
        console.log(
          `[${String(i + 1).padStart(2, "0")}/${prepared.length}] SKIP (já existe) ${rec.name} (${formatCnpj(rec.document)})`,
        );
        reportItems.push({
          status: "skipped_existing",
          rowNumbers: rec.rowNumbers,
          name: rec.name,
          document: rec.document,
        });
        continue;
      }

      let enriched;
      if (args.enrich) {
        enriched = await enrichClient(rec, municipalityIndex);
        if (enriched.source) {
          enrichedCount++;
        } else {
          failedEnrichCount++;
        }
        if (args.delayMs > 0 && i < prepared.length - 1) {
          await sleep(args.delayMs);
        }
      } else {
        enriched = {
          source: null,
          legalName: rec.name,
          tradeName: null,
          phone: null,
          taxRegime: null,
          email: rec.primaryEmail,
          statusText: null,
          address: null,
        };
      }

      if (!enriched.address) {
        missingAddressCount++;
      }

      const clientPayload = {
        company_id: company.id,
        name: rec.name.slice(0, 200),
        person_type: "organization",
        document: rec.document,
        legal_name: (enriched.legalName || rec.name).slice(0, 200),
        trade_name: enriched.tradeName ? enriched.tradeName.slice(0, 200) : null,
        icms_taxpayer_indicator: "non_taxpayer",
        tax_regime: enriched.taxRegime,
        email: enriched.email,
        financial_email: rec.financialEmail,
        billing_emails: rec.billingEmails,
        batch_billing_enabled: true,
        phone: enriched.phone,
      };

      const addrSummary = enriched.address
        ? `${enriched.address.city}/${enriched.address.state} (${enriched.address.postalCode}, IBGE ${enriched.address.codMunicipioIbge ?? "n/d"})`
        : "SEM ENDEREÇO";

      const emailSummary = [
        clientPayload.email ? `email=${clientPayload.email}` : null,
        clientPayload.financial_email ? `fin=${clientPayload.financial_email}` : null,
        clientPayload.billing_emails.length > 0
          ? `+${clientPayload.billing_emails.length} cob`
          : null,
      ]
        .filter(Boolean)
        .join(" | ");

      if (args.apply) {
        await sql.begin(async (tx) => {
          let clientId;

          if (alreadyExists && args.updateExisting) {
            const [updated] = await tx`
              UPDATE clients
              SET
                legal_name = COALESCE(NULLIF(legal_name, ''), ${clientPayload.legal_name}),
                trade_name = COALESCE(trade_name, ${clientPayload.trade_name}),
                email = COALESCE(email, ${clientPayload.email}),
                financial_email = COALESCE(financial_email, ${clientPayload.financial_email}),
                billing_emails = CASE
                  WHEN cardinality(billing_emails) = 0 THEN ${clientPayload.billing_emails}::text[]
                  ELSE billing_emails
                END,
                phone = COALESCE(phone, ${clientPayload.phone}),
                tax_regime = COALESCE(tax_regime, ${clientPayload.tax_regime}),
                updated_at = NOW()
              WHERE id = ${alreadyExists.id}
              RETURNING id
            `;
            clientId = updated.id;
            updatedClients++;
          } else {
            const [inserted] = await tx`
              INSERT INTO clients (
                company_id,
                name,
                person_type,
                document,
                legal_name,
                trade_name,
                icms_taxpayer_indicator,
                tax_regime,
                email,
                financial_email,
                billing_emails,
                batch_billing_enabled,
                phone
              )
              VALUES (
                ${clientPayload.company_id},
                ${clientPayload.name},
                ${clientPayload.person_type},
                ${clientPayload.document},
                ${clientPayload.legal_name},
                ${clientPayload.trade_name},
                ${clientPayload.icms_taxpayer_indicator},
                ${clientPayload.tax_regime},
                ${clientPayload.email},
                ${clientPayload.financial_email},
                ${clientPayload.billing_emails}::text[],
                ${clientPayload.batch_billing_enabled},
                ${clientPayload.phone}
              )
              RETURNING id
            `;
            clientId = inserted.id;
            insertedClients++;
          }

          if (enriched.address) {
            const [existingAddr] = await tx`
              SELECT id
              FROM addresses
              WHERE company_id = ${company.id}
                AND owner_type = 'client'
                AND client_owner_id = ${clientId}
                AND is_primary = true
              LIMIT 1
            `;

            if (!existingAddr) {
              await tx`
                INSERT INTO addresses (
                  company_id,
                  owner_type,
                  client_owner_id,
                  type,
                  is_primary,
                  street,
                  number,
                  complement,
                  neighborhood,
                  city,
                  state,
                  country,
                  postal_code,
                  cod_municipio_ibge
                )
                VALUES (
                  ${company.id},
                  'client',
                  ${clientId},
                  'main',
                  true,
                  ${enriched.address.street},
                  ${enriched.address.number},
                  ${enriched.address.complement},
                  ${enriched.address.neighborhood},
                  ${enriched.address.city},
                  ${enriched.address.state},
                  'Brasil',
                  ${enriched.address.postalCode},
                  ${enriched.address.codMunicipioIbge}
                )
              `;
              insertedAddresses++;
            }
          }
        });
      }

      const actionTag = args.apply
        ? alreadyExists
          ? "UPDATED"
          : "INSERTED"
        : alreadyExists
          ? "WOULD UPDATE"
          : "WOULD INSERT";

      const rfbTag = enriched.source ? `[${enriched.source}${enriched.statusText && enriched.statusText.toUpperCase() !== "ATIVA" ? `:${enriched.statusText}` : ""}]` : "[planilha]";

      console.log(
        `[${String(i + 1).padStart(2, "0")}/${prepared.length}] ${actionTag} ${rfbTag} ${clientPayload.name} (${formatCnpj(clientPayload.document)}) -> ${clientPayload.legal_name} | ${addrSummary}${emailSummary ? ` | ${emailSummary}` : ""}`,
      );

      for (const note of rec.notes) {
        console.log(`       ↳ nota: ${note}`);
      }

      reportItems.push({
        status: actionTag.toLowerCase().replace(/\s+/g, "_"),
        rowNumbers: rec.rowNumbers,
        source: enriched.source,
        rfbStatus: enriched.statusText,
        client: clientPayload,
        address: enriched.address,
        spreadsheetExtras: {
          sindico: rec.sindico || null,
          administradora: rec.administradora || null,
        },
        notes: rec.notes,
      });
    }

    console.log("\n==================================================================");
    console.log("RESUMO");
    console.log("==================================================================");
    console.log(`Total aptos para importação:  ${prepared.length}`);
    console.log(`Ignorados (CNPJ inválido):    ${skippedInvalid.length}`);
    console.log(`Ignorados (já cadastrados):   ${skippedExisting}`);
    if (args.enrich) {
      console.log(`Enriquecidos via RFB:         ${enrichedCount}/${prepared.length - skippedExisting}`);
      console.log(`Sem retorno na RFB:           ${failedEnrichCount}`);
    }
    console.log(`Sem endereço completo:        ${missingAddressCount}`);
    if (args.apply) {
      console.log(`Clientes inseridos:           ${insertedClients}`);
      console.log(`Clientes atualizados:         ${updatedClients}`);
      console.log(`Endereços inseridos:          ${insertedAddresses}`);
    } else {
      console.log(`\nSimulação concluída. Nenhum dado foi gravado no banco.`);
      console.log(`Para executar de verdade, rode novamente adicionando --apply.`);
    }

    if (args.reportOut) {
      const outPath = path.resolve(args.reportOut);
      await fs.writeFile(
        outPath,
        JSON.stringify(
          {
            mode: args.apply ? "apply" : "dry-run",
            company,
            sourceFile: resolvedFile,
            sheetName,
            mergeLog,
            skippedInvalid,
            items: reportItems,
          },
          null,
          2,
        ),
        "utf8",
      );
      console.log(`Relatório salvo em: ${outPath}`);
    }
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error("Erro na importação:", error);
  process.exit(1);
});
