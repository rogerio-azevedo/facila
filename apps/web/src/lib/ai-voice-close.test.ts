import { describe, expect, it } from "vitest";

import {
  estimateGeminiVoiceCostUsd,
  isSupportedVoiceMimeType,
  matchCatalogItem,
  normalizeVoiceMimeType,
  parseAndEnrichVoiceClosePayload,
} from "./ai-voice-close";

describe("ai-voice-close helpers", () => {
  it("normalizes common mobile and browser audio mime types", () => {
    expect(normalizeVoiceMimeType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeVoiceMimeType("audio/x-m4a")).toBe("audio/mp4");
    expect(normalizeVoiceMimeType("audio/mp3")).toBe("audio/mpeg");
    expect(isSupportedVoiceMimeType("audio/webm;codecs=opus")).toBe(true);
    expect(isSupportedVoiceMimeType("application/pdf")).toBe(false);
  });

  it("estimates realistic Gemini 2.5 Flash-Lite voice cost", () => {
    // 1.500 audio/text input tokens + 500 output tokens ≈ $0.00065
    const cost = estimateGeminiVoiceCostUsd("gemini-2.5-flash-lite", 1500, 500);
    expect(cost).toBeGreaterThan(0.0005);
    expect(cost).toBeLessThan(0.002);
  });

  it("matches detected items against company catalog by SKU or name and strips markdown fences", () => {
    const catalog = [
      {
        id: "prod-1",
        kind: "product" as const,
        code: "IVP-3000",
        name: "Sensor Infravermelho IVP 3000 PET",
        unit: "UN",
        unitPrice: 129.9,
      },
      {
        id: "srv-1",
        kind: "service" as const,
        code: "VIS-TEC",
        name: "Visita Técnica Corretiva",
        unit: "SV",
        unitPrice: 180,
      },
    ];

    expect(matchCatalogItem("IVP-3000", "product", catalog)?.id).toBe("prod-1");
    expect(matchCatalogItem("sensor infravermelho", "product", catalog)?.id).toBe("prod-1");

    const raw = `\`\`\`json
    {
      "transcript": "Troquei o sensor infravermelho do hall, serial SN9981, e testei a central.",
      "technicalReport": "Substituído sensor infravermelho com falha no hall de entrada e validado disparo na central.",
      "customerSummary": "Substituímos o sensor de movimento da entrada e confirmamos o funcionamento normal do alarme.",
      "suggestedLaborMinutes": 45,
      "detectedItems": [
        {
          "itemKind": "product",
          "description": "Sensor Infravermelho",
          "catalogCodeOrName": "IVP-3000",
          "quantity": 1,
          "unit": "UN",
          "serialNumbers": ["SN9981"],
          "confidence": "high"
        }
      ],
      "checklistSuggestions": [
        { "label": "Testar disparo de zona na central", "status": "ok", "note": "Zona 2 ok" }
      ],
      "followUpOpportunities": [
        { "title": "Câmera adicional no portão lateral", "notes": "Cliente pediu orçamento", "estimatedValue": 650 }
      ]
    }
    \`\`\``;

    const result = parseAndEnrichVoiceClosePayload(raw, {
      catalog,
      defaultBillingMode: "included_in_contract",
    });

    expect(result.suggestedLaborMinutes).toBe(45);
    expect(result.detectedItems).toHaveLength(1);
    expect(result.detectedItems[0]).toMatchObject({
      matchedCatalogId: "prod-1",
      matchedCatalogCode: "IVP-3000",
      unitPrice: 129.9,
      billingMode: "included_in_contract",
      serialNumbers: ["SN9981"],
      confidence: "high",
    });
    expect(result.followUpOpportunities[0]?.title).toContain("portão lateral");
  });
});
