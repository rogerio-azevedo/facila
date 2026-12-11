import { UnitMapWorkspace } from "@/components/maps/unit-map-workspace";
import { PROXIMITY_RADIUS_OPTIONS_KM } from "@/lib/geo-helpers";
import { loadUnitMapData } from "@/server/maps/unit-map";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type MapsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function parseInitialRadius(raw: string | string[] | undefined): number {
  if (typeof raw !== "string") return 2;
  const parsed = Number(raw);
  if (
    Number.isFinite(parsed) &&
    (PROXIMITY_RADIUS_OPTIONS_KM as readonly number[]).includes(parsed)
  ) {
    return parsed;
  }
  return 2;
}

export default async function MapsPage({ searchParams }: MapsPageProps) {
  const [ctx, params] = await Promise.all([
    requireCompanyPagePermission("clients:read"),
    searchParams,
  ]);

  const data = await loadUnitMapData(ctx);

  const initialFocusId = typeof params.focus === "string" ? params.focus : null;
  const initialRadiusKm = parseInitialRadius(params.radius);
  const initialPresentation = params.present === "1" || params.present === "true";

  return (
    <UnitMapWorkspace
      data={data}
      initialFocusId={initialFocusId}
      initialRadiusKm={initialRadiusKm}
      initialPresentation={initialPresentation}
    />
  );
}
