import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildBrazilianGeocodeQuery,
  geocodeBrazilianAddress,
  pickMatchingHereItem,
  sanitizeGeocodeNumber,
} from "@/server/maps/geocode-address";

describe("geocode-address", () => {
  describe("sanitizeGeocodeNumber", () => {
    it("remove placeholders como S/N, SN, NAOINF e 0", () => {
      expect(sanitizeGeocodeNumber("S/N")).toBeNull();
      expect(sanitizeGeocodeNumber("SN")).toBeNull();
      expect(sanitizeGeocodeNumber("NAOINF")).toBeNull();
      expect(sanitizeGeocodeNumber("Não informado")).toBeNull();
      expect(sanitizeGeocodeNumber("0")).toBeNull();
      expect(sanitizeGeocodeNumber("  ")).toBeNull();
    });

    it("preserva números válidos", () => {
      expect(sanitizeGeocodeNumber("35")).toBe("35");
      expect(sanitizeGeocodeNumber(" 2929 ")).toBe("2929");
      expect(sanitizeGeocodeNumber("120-A")).toBe("120-A");
    });
  });

  describe("buildBrazilianGeocodeQuery", () => {
    it("monta consulta sem placeholders e sem PII", () => {
      expect(
        buildBrazilianGeocodeQuery({
          street: "RUA DIOGENES MALACARNE",
          number: "NAOINF",
          neighborhood: "PRAIA DA COSTA",
          city: "Vila Velha",
          state: "es",
          postalCode: "29101-210",
        }),
      ).toBe("RUA DIOGENES MALACARNE, PRAIA DA COSTA, Vila Velha, ES, 29101210");
    });

    it("retorna null quando há menos de 2 campos úteis", () => {
      expect(buildBrazilianGeocodeQuery({ street: "Rua A" })).toBeNull();
      expect(buildBrazilianGeocodeQuery({})).toBeNull();
    });
  });

  describe("pickMatchingHereItem", () => {
    it("seleciona o candidato que corresponde à UF esperada", () => {
      const picked = pickMatchingHereItem(
        [
          {
            address: { stateCode: "DF", city: "Brasília" },
            position: { lat: -15.78, lng: -47.92 },
          },
          {
            address: { stateCode: "ES", city: "Vitória" },
            position: { lat: -20.28, lng: -40.29 },
          },
        ],
        "ES",
      );

      expect(picked?.position).toEqual({ lat: -20.28, lng: -40.29 });
    });

    it("rejeita resultados quando todos pertencem a outra UF", () => {
      const picked = pickMatchingHereItem(
        [
          {
            address: { stateCode: "DF", city: "Brasília" },
            position: { lat: -15.78, lng: -47.92 },
          },
        ],
        "ES",
      );

      expect(picked).toBeNull();
    });
  });

  describe("geocodeBrazilianAddress", () => {
    it("retorna unconfigured quando HERE_API_KEY não está presente", async () => {
      const result = await geocodeBrazilianAddress(
        {
          street: "Rua José de Almeida Rebouças",
          number: "35",
          city: "Vitória",
          state: "ES",
        },
        { apiKey: "" },
      );

      expect(result).toEqual({ status: "unconfigured" });
    });

    it("tenta novamente sem o número quando a primeira busca não encontra na UF", async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ items: [] }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              items: [
                {
                  resultType: "street",
                  address: {
                    label: "Rua José de Almeida Rebouças, Vitória - ES",
                    stateCode: "ES",
                  },
                  position: { lat: -20.2761, lng: -40.2901 },
                },
              ],
            }),
            { status: 200 },
          ),
        );

      const result = await geocodeBrazilianAddress(
        {
          street: "Rua José de Almeida Rebouças",
          number: "35",
          neighborhood: "Mata da Praia",
          city: "Vitória",
          state: "ES",
          postalCode: "29066150",
        },
        { apiKey: "test-key", fetchImpl: fetchMock },
      );

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result).toEqual({
        status: "ok",
        lat: -20.2761,
        lng: -40.2901,
        resultType: "street",
        label: "Rua José de Almeida Rebouças, Vitória - ES",
      });
    });
  });
});
