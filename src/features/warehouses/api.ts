import { get, getAll, patch, post, put } from "@/shared/api/http";
import { graphql } from "@/shared/api/graphql";
import { ApiError } from "@/shared/api/errors";
import type {
  CreateRegionInput,
  RetailerDistance,
  UpdateRegionInput,
  Warehouse,
  WarehouseDetail,
  WarehouseInput,
  WarehouseInventoryItem,
  WarehouseKeeperOption,
  WarehouseRegion,
  WarehouseStatus,
  WarehouseType,
} from "./types";

interface RawRegion {
  id?: string;
  code?: string;
  name?: string;
  description?: string | null;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

function normalizeRegion(raw: RawRegion): WarehouseRegion {
  return {
    id: String(raw.id ?? ""),
    code: String(raw.code ?? ""),
    name: String(raw.name ?? ""),
    description: raw.description ?? null,
    isActive: raw.isActive ?? true,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

interface RawWarehouseKeeper {
  userId?: string;
  userFullName?: string;
  fullName?: string;
  email?: string;
  userEmail?: string;
  assignedAt?: string;
  isActive?: boolean;
}

interface RawWarehouse {
  id?: string;
  warehouseId?: string;
  code?: string;
  warehouseCode?: string;
  name?: string;
  warehouseName?: string;
  address?: string;
  lat?: number;
  lng?: number;
  latitude?: number;
  longitude?: number;
  type?: string;
  warehouseType?: string;
  keeperId?: string | null;
  keeperUserId?: string | null;
  keeperName?: string | null;
  warehouseKeeperName?: string | null;
  keepers?: RawWarehouseKeeper[] | null;
  capacityPallets?: number;
  capacity?: number;
  minStock?: number;
  minStockPerSku?: number;
  minRegionalStock?: number;
  minimumStockThresholdCartons?: number;
  isActive?: boolean;
  status?: string;
  batchCount?: number;
  inventory?: RawInventoryItem[];
  batches?: RawInventoryItem[];
  retailerDistances?: RawRetailerDistance[];
  regionId?: string;
  region_id?: string;
  regionName?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface RawInventoryItem {
  id?: string;
  batchId?: string;
  code?: string;
  batchCode?: string;
  sku?: string;
  productCode?: string;
  productName?: string;
  expiry?: string;
  expiryDate?: string;
  expirationDate?: string;
  onHand?: number;
  onHandQuantity?: number;
  reservedQuantity?: number;
  availableQuantity?: number;
  quantityOnHand?: number;
  held?: number;
  quantityReserved?: number;
  reserved?: number;
  available?: number;
  quantityAvailable?: number;
  remainingDays?: number;
  expiryStatus?: "Normal" | "NearExpiry" | "Expired" | "Disposed";
}

interface RawRetailerDistance {
  retailerId?: string;
  retailerCode?: string;
  code?: string;
  retailerName?: string;
  name?: string;
  lat?: number;
  lng?: number;
  km?: number;
  distanceKm?: number;
  distanceMeters?: number;
  transitDays?: number | null;
  estimatedCost?: number | null;
  withinRange?: boolean;
}

const LEGACY_METERS_AS_KILOMETERS_THRESHOLD = 10_000;

type NormalizedRetailerDistance = {
  km: number;
  correctedLegacyMeters: boolean;
};

/**
 * MapDistanceCache and the transit-table API use metres as their canonical
 * unit. Older warehouse-detail payloads have, however, exposed that same
 * value through `km`/`distanceKm`. Treat only implausibly large Vietnamese
 * road distances as that legacy metre value; legitimate kilometre values keep
 * their declared unit.
 */
export function normalizeRetailerDistanceKm(
  raw: RawRetailerDistance,
): NormalizedRetailerDistance {
  if (typeof raw.distanceMeters === "number" && Number.isFinite(raw.distanceMeters)) {
    return {
      km: Math.round((raw.distanceMeters / 1000) * 10) / 10,
      correctedLegacyMeters: false,
    };
  }

  const declaredKm =
    typeof raw.km === "number"
      ? raw.km
      : typeof raw.distanceKm === "number"
        ? raw.distanceKm
        : 0;
  const correctedLegacyMeters =
    Number.isFinite(declaredKm) &&
    declaredKm >= LEGACY_METERS_AS_KILOMETERS_THRESHOLD;

  return {
    km: Math.round((correctedLegacyMeters ? declaredKm / 1000 : declaredKm) * 10) / 10,
    correctedLegacyMeters,
  };
}

// inventory field does NOT exist on WarehouseEntity — detail falls back to REST /batches.
// Hot Chocolate 16.5 estimates variable filter inputs conservatively (HC0047).
// Keep both the page bound and this fixed boolean filter literal in the document.
const WAREHOUSES_GRAPHQL_PAGE_SIZE = 50;

function buildWarehousesListQuery(first: number, hasAfter: boolean, includeInactive: boolean): string {
  const afterArg = hasAfter ? ', after: $after' : '';
  const afterDecl = hasAfter ? '($after: String!)' : '';
  const whereArg = includeInactive ? '' : ', where: { isActive: { eq: true } }';
  return `
    query WarehousesList${afterDecl} {
      entities {
        warehouses(first: ${first}${afterArg}${whereArg}, order: [{ id: ASC }]) {
          nodes {
            id
            code
            name
            address
            minimumStockThresholdCartons
            isActive
            regionId
            createdAt
            updatedAt
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  `;
}

const WAREHOUSE_DETAIL_QUERY = `
  query WarehouseDetailById($id: UUID!) {
    entities {
      warehouses(first: 1, where: { id: { eq: $id } }) {
        nodes {
          id
          code
          name
          address
          minimumStockThresholdCartons
          isActive
          regionId
          createdAt
          updatedAt
        }
      }
    }
  }
`;


function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function normalizeType(raw: RawWarehouse): WarehouseType {
  const t = String(raw.type ?? raw.warehouseType ?? "Regional").toLowerCase();
  if (t === "central" || t.includes("tổng") || t === "1") return "Central";
  return "Regional";
}

function normalizeStatus(raw: RawWarehouse): WarehouseStatus {
  if (typeof raw.isActive === "boolean")
    return raw.isActive ? "Active" : "Paused";
  if (
    raw.status === "Paused" ||
    raw.status === "Inactive" ||
    raw.status === "Locked"
  )
    return "Paused";
  return "Active";
}

function normalizeInventoryItem(raw: RawInventoryItem): WarehouseInventoryItem {
  const available = Number(raw.available ?? raw.quantityAvailable ?? raw.availableQuantity ?? 0);
  const held = Number(raw.held ?? raw.reserved ?? raw.quantityReserved ?? raw.reservedQuantity ?? 0);
  const onHand = Number(raw.onHand ?? raw.quantityOnHand ?? raw.onHandQuantity ?? available + held);
  const expiry = String(raw.expiry ?? raw.expiryDate ?? raw.expirationDate ?? "").slice(0, 10);
  let remainingDays = raw.remainingDays;
  if (remainingDays === undefined && expiry) {
    const diff = Math.ceil(
      (new Date(expiry).getTime() - Date.now()) / 86400000,
    );
    if (Number.isFinite(diff)) remainingDays = diff;
  }
  const expiryStatus: WarehouseInventoryItem["expiryStatus"] =
    raw.expiryStatus ??
    (remainingDays !== undefined
      ? remainingDays <= 0
        ? "Expired"
        : remainingDays <= 10
          ? "NearExpiry"
          : "Normal"
      : "Normal");

  return {
    id: raw.id ?? raw.batchId,
    code: String(raw.code ?? raw.batchCode ?? "—"),
    sku: String(raw.sku ?? raw.productCode ?? "—"),
    productName: String(raw.productName ?? raw.sku ?? raw.productCode ?? "—"),
    expiry,
    onHand,
    held,
    available,
    remainingDays,
    expiryStatus,
  };
}

function normalizeWarehouse(raw: RawWarehouse): Warehouse {
  const type = normalizeType(raw);
  const status = normalizeStatus(raw);
  const invList = raw.inventory ?? raw.batches;
  const minStockVal = Number(
    raw.minimumStockThresholdCartons ??
      raw.minStock ??
      raw.minStockPerSku ??
      raw.minRegionalStock,
  );
  const firstKeeper =
    Array.isArray(raw.keepers) && raw.keepers[0] ? raw.keepers[0] : null;
  const keeperId =
    firstKeeper?.userId ?? raw.keeperId ?? raw.keeperUserId ?? null;
  const keeperName =
    firstKeeper?.userFullName ??
    firstKeeper?.fullName ??
    raw.keeperName ??
    raw.warehouseKeeperName ??
    null;

  const regionId = String(raw.regionId ?? raw.region_id ?? "");
  return {
    id: raw.id ?? raw.warehouseId,
    code: String(raw.code ?? raw.warehouseCode ?? ""),
    name: String(raw.name ?? raw.warehouseName ?? ""),
    regionId,
    regionName: raw.regionName,
    address: String(raw.address ?? ""),
    lat: Number(raw.lat ?? raw.latitude ?? 0),
    lng: Number(raw.lng ?? raw.longitude ?? 0),
    type,
    keeperId,
    keeperName,
    keeperNames: keeperNamesOf(raw.keepers),
    capacityPallets: Number(raw.capacityPallets ?? raw.capacity ?? 0),
    minStock:
      !Number.isNaN(minStockVal) && minStockVal > 0
        ? minStockVal
        : type === "Central"
          ? 80
          : 30,
    isActive: status === "Active",
    status,
    batchCount:
      typeof raw.batchCount === "number"
        ? raw.batchCount
        : Array.isArray(invList)
          ? invList.length
          : 0,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

/** Road distance estimate (Haversine * 1.3 road factor, matching prototype roadKm) */
export function estimateRoadKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const straight = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(straight * 1.3 * 10) / 10;
}

function quoteRetailerTransit(
  km: number,
  dmaxKm = 20,
  bands: { fromKm: number; toKm: number; days: number; cost: number }[] = [
    { fromKm: 0, toKm: 10, days: 1, cost: 300000 },
    { fromKm: 10, toKm: 20, days: 2, cost: 500000 },
  ],
): { days: number; cost: number } | null {
  if (km > dmaxKm) return null;
  const matched =
    bands.find((b) => km >= b.fromKm && km <= b.toKm) ??
    bands[bands.length - 1];
  return matched
    ? { days: matched.days, cost: matched.cost }
    : { days: km <= 10 ? 1 : 2, cost: km <= 10 ? 300000 : 500000 };
}

const codeToIdMap = new Map<string, string>();
const keeperOverrideMap = new Map<
  string,
  { keeperId: string | null; keeperName: string | null }
>();
const minStockOverrideMap = new Map<string, number>();

function rememberWarehouse(w: Warehouse): Warehouse {
  if (w.code && w.id) codeToIdMap.set(w.code.toUpperCase(), w.id);
  const keeperOv = keeperOverrideMap.get(w.code.toUpperCase());
  if (keeperOv) {
    w.keeperId = keeperOv.keeperId;
    w.keeperName = keeperOv.keeperName;
  }
  const minOv = minStockOverrideMap.get(w.code.toUpperCase());
  if (minOv !== undefined) {
    w.minStock = minOv;
  }
  return w;
}

async function resolveWarehouseId(idOrCode: string): Promise<string> {
  if (isUuid(idOrCode)) return idOrCode;
  const cached = codeToIdMap.get(idOrCode.toUpperCase());
  if (cached && isUuid(cached)) return cached;
  const all = await warehouseApi.list();
  const found = all.find(
    (w) => w.code.toUpperCase() === idOrCode.toUpperCase() || w.id === idOrCode,
  );
  if (found?.id) {
    codeToIdMap.set(found.code.toUpperCase(), found.id);
    return found.id;
  }
  return idOrCode;
}

/** All assigned keepers' names (WarehouseResult.Keepers), never IDs. */
export function keeperNamesOf(keepers: RawWarehouseKeeper[] | null | undefined): string[] {
  return (keepers ?? [])
    .map((k) => (k.userFullName ?? k.fullName ?? '').trim())
    .filter(Boolean);
}

async function enrichKeepersFromUsers(
  warehouses: Warehouse[],
): Promise<Warehouse[]> {
  if (warehouses.every((w) => w.keeperName)) return warehouses;
  try {
    const keepers = await warehouseApi.listKeepers();
    if (!keepers.length) return warehouses;
    return warehouses.map((w) => {
      if (w.keeperName) return w;
      const matched = keepers.find(
        (k) =>
          k.scope &&
          (k.scope.toLowerCase().includes(w.code.toLowerCase()) ||
            k.scope.toLowerCase().includes(w.name.toLowerCase()) ||
            (w.id && k.scope.toLowerCase().includes(w.id.toLowerCase()))),
      );
      if (matched) {
        return { ...w, keeperId: matched.id, keeperName: matched.name };
      }
      return w;
    });
  } catch {
    return warehouses;
  }
}

type KeeperAccount = { id: string; fullName: string };
type KeeperAssignment = { userAccountId: string; warehouseId: string };
type KeeperConnection<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };

async function readKeeperPages<T>(field: 'userAccounts' | 'userWarehouseAssignments', selection: string): Promise<T[]> {
  const rows: T[] = [];
  const cursors = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const where = field === 'userAccounts'
      ? 'where: { role: { eq: "WarehouseKeeper" }, isActive: { eq: true } }'
      : 'where: { isActive: { eq: true } }';
    const data: { entities: Record<string, KeeperConnection<T>> } = await graphql(`
      query WarehouseKeepers($after: String) { entities {
        ${field}(first: 50, after: $after, ${where}, order: [{ id: ASC }]) {
          nodes { ${selection} } pageInfo { hasNextPage endCursor }
        }
      } }`, { after });
    const page = data.entities?.[field];
    if (!page || !Array.isArray(page.nodes) || !page.pageInfo) throw new Error('Không tải được thông tin thủ kho.');
    rows.push(...page.nodes);
    if (!page.pageInfo.hasNextPage) return rows;
    const next = page.pageInfo.endCursor;
    if (!next || cursors.has(next)) throw new Error('Phân trang thủ kho không hợp lệ.');
    cursors.add(next);
    after = next;
  }
}

export async function listWarehouseKeeperNames(): Promise<Map<string, string[]>> {
  const [users, assignments] = await Promise.all([
    readKeeperPages<KeeperAccount>('userAccounts', 'id fullName'),
    readKeeperPages<KeeperAssignment>('userWarehouseAssignments', 'userAccountId warehouseId'),
  ]);
  const names = new Map(users.map(user => [user.id, user.fullName.trim()]));
  const result = new Map<string, string[]>();
  for (const assignment of assignments) {
    const name = names.get(assignment.userAccountId);
    if (!name) continue;
    const existing = result.get(assignment.warehouseId) ?? [];
    if (!existing.includes(name)) existing.push(name);
    result.set(assignment.warehouseId, existing);
  }
  return result;
}

export const warehouseApi = {
  /** Distinct pallets with ≥1 Available carton in the warehouse (GET /inventory/pallet-count, scope enforced server-side). */
  palletCount: async (warehouseId: string): Promise<number> =>
    (await get<{ currentPalletCount: number }>('/inventory/pallet-count', { warehouseId })).currentPalletCount,
  async listRegions(includeInactive = true): Promise<WarehouseRegion[]> {
    const res = await getAll<RawRegion>("/regions", { includeInactive });
    return res.map(normalizeRegion);
  },

  async getRegion(id: string): Promise<WarehouseRegion> {
    const res = await get<RawRegion>(`/regions/${id}`);
    return normalizeRegion(res);
  },

  async createRegion(input: CreateRegionInput): Promise<WarehouseRegion> {
    const payload = {
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      description: input.description?.trim() || null,
    };
    const res = await post<RawRegion>("/regions", payload);
    return normalizeRegion({ ...payload, ...res, id: res?.id || "" });
  },

  async updateRegion(id: string, input: UpdateRegionInput): Promise<WarehouseRegion> {
    const payload = {
      name: input.name.trim(),
      description: input.description?.trim() || null,
    };
    const res = await put<RawRegion>(`/regions/${id}`, payload);
    return normalizeRegion({ ...payload, ...res, id });
  },

  async updateRegionStatus(id: string, isActive: boolean): Promise<void> {
    await patch(`/regions/${id}/status`, { isActive });
  },

  async list(includeInactive = true): Promise<Warehouse[]> {
    const allNodes: RawWarehouse[] = [];
    let after: string | undefined;
    let hasNextPage = true;
    const cursors = new Set<string>();

    while (hasNextPage) {
      const query = buildWarehousesListQuery(WAREHOUSES_GRAPHQL_PAGE_SIZE, !!after, includeInactive);
      const vars: Record<string, unknown> = {};
      if (after) vars.after = after;
      const data = await graphql<{
        entities: {
          warehouses: {
            nodes: RawWarehouse[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          };
        };
      }>(query, vars);
      const conn = data?.entities?.warehouses;
      if (!conn || !Array.isArray(conn.nodes) || !conn.pageInfo) {
        throw new ApiError(502, 'Không tải được danh sách kho', 'Phản hồi GraphQL không hợp lệ.');
      }
      allNodes.push(...conn.nodes);
      hasNextPage = conn.pageInfo.hasNextPage;
      if (hasNextPage) {
        const next = conn.pageInfo.endCursor;
        if (!next || cursors.has(next)) {
          throw new ApiError(502, 'Không tải được danh sách kho', 'Con trỏ phân trang kho không hợp lệ.');
        }
        cursors.add(next);
        after = next;
      }
    }

    const items = allNodes.map(normalizeWarehouse).map(rememberWarehouse);
    return enrichKeepersFromUsers(items);
  },

  async get(
    idOrCode: string,
    canViewInventory = true,
  ): Promise<WarehouseDetail> {
    let rawDetail: RawWarehouse | null = null;

    const targetId = await resolveWarehouseId(idOrCode);
    if (isUuid(targetId)) {
      try {
        const data = await graphql<{ entities: { warehouses: { nodes: RawWarehouse[] } } }>(
          WAREHOUSE_DETAIL_QUERY,
          { id: targetId },
        );
        const node = data?.entities?.warehouses?.nodes?.[0];
        if (node) rawDetail = node;
      } catch (err) {
        console.warn('[warehouseApi.get] GraphQL detail failed:', err);
      }
      // GraphQL `warehouses` has no coordinates (they live on WarehouseResult); take them from REST.
      if (rawDetail) {
        try {
          const rest = await get<RawWarehouse>(`/warehouses/${targetId}`);
          // Keeper assignments (WarehouseResult.Keepers) are REST-only as well.
          rawDetail = { ...rawDetail, latitude: rest.latitude ?? rest.lat, longitude: rest.longitude ?? rest.lng, keepers: rest.keepers };
        } catch {
          // Coordinates stay unknown; the page shows the placeholder.
        }
      }
    }
    if (!rawDetail) {
      try {
        rawDetail = await get<RawWarehouse>(`/warehouses/${targetId}`);
      } catch {
        const all = await warehouseApi.list();
        const matched = all.find(
          (w) =>
            w.code.toUpperCase() === idOrCode.toUpperCase() ||
            w.id === idOrCode,
        );
        if (matched) rawDetail = matched;
      }
    }

    if (!rawDetail) {
      throw new Error(`Không tìm thấy kho ${idOrCode}`);
    }

    const baseList = await enrichKeepersFromUsers([
      rememberWarehouse(normalizeWarehouse(rawDetail)),
    ]);
    const base = baseList[0];

    // 1. Inventory batches
    let inventory: WarehouseInventoryItem[] = Array.isArray(
      rawDetail.inventory ?? rawDetail.batches,
    )
      ? (rawDetail.inventory ?? rawDetail.batches ?? []).map(
          normalizeInventoryItem,
        )
      : [];

    if (inventory.length === 0 && canViewInventory) {
      try {
        // Backend has no GET /batches; batch stock per warehouse is GET /inventory?warehouseId= (BatchInventoryResult[], unpaged).
        const batchRes = await get<RawInventoryItem[]>("/inventory", {
          warehouseId: base.id,
        });
        inventory = batchRes.map(normalizeInventoryItem);
      } catch {
        // Ignore if batches endpoint is not available for role
      }
    }

    const batchCount = base.batchCount || inventory.length;

    // 2. Retailer road distances & transit table quote
    let transitTableVersion = 1;
    let dmaxRetailerKm = 20;
    let bands = [
      { fromKm: 0, toKm: 10, days: 1, cost: 300000 },
      { fromKm: 10, toKm: 20, days: 2, cost: 500000 },
    ];

    try {
      let ttRes: {
        version?: number;
        maxServingDistanceMeters?: number;
        bands?: {
          minDistanceMeters: number;
          maxDistanceMeters: number;
          transitMinutes: number;
          estimatedCostAmount: number;
        }[];
      } | null = null;

      try {
        ttRes = await get("/transit-tables/current");
      } catch {
        ttRes = await get("/transit-tables/active");
      }

      if (ttRes) {
        if (ttRes.version) transitTableVersion = ttRes.version;
        if (ttRes.maxServingDistanceMeters) {
          dmaxRetailerKm = Math.round(ttRes.maxServingDistanceMeters / 1000);
        }
        if (Array.isArray(ttRes.bands) && ttRes.bands.length > 0) {
          bands = ttRes.bands.map((b) => ({
            fromKm: b.minDistanceMeters / 1000,
            toKm: b.maxDistanceMeters / 1000,
            days: Math.max(1, Math.round(b.transitMinutes / 1440)),
            cost: b.estimatedCostAmount,
          }));
        }
      }
    } catch {
      // Keep default active transit table settings
    }

    let retailerDistances: RetailerDistance[];
    if (
      Array.isArray(rawDetail.retailerDistances) &&
      rawDetail.retailerDistances.length > 0
    ) {
      retailerDistances = rawDetail.retailerDistances.map((r) => {
        const { km, correctedLegacyMeters } = normalizeRetailerDistanceKm(r);
        const quote = quoteRetailerTransit(km, dmaxRetailerKm, bands);
        return {
          retailerId: r.retailerId,
          retailerCode: String(r.retailerCode ?? r.code ?? ""),
          retailerName: String(r.retailerName ?? r.name ?? ""),
          lat: r.lat,
          lng: r.lng,
          km,
          transitDays:
            !correctedLegacyMeters && r.transitDays !== undefined
              ? r.transitDays
              : (quote?.days ?? null),
          estimatedCost:
            !correctedLegacyMeters && r.estimatedCost !== undefined
              ? r.estimatedCost
              : (quote?.cost ?? null),
          withinRange:
            !correctedLegacyMeters && r.withinRange !== undefined
              ? r.withinRange
              : km <= dmaxRetailerKm,
        };
      });
    } else {
      try {
        const retailers = await getAll<{
          id?: string;
          code?: string;
          retailerCode?: string;
          name?: string;
          lat?: number;
          lng?: number;
          latitude?: number;
          longitude?: number;
        }>("/retailers");
        retailerDistances = retailers.map((r) => {
          const rLat = Number(r.lat ?? r.latitude ?? 10.87);
          const rLng = Number(r.lng ?? r.longitude ?? 106.65);
          const km = estimateRoadKm(base.lat, base.lng, rLat, rLng);
          const quote = quoteRetailerTransit(km, dmaxRetailerKm, bands);
          return {
            retailerId: r.id,
            retailerCode: String(r.code ?? r.retailerCode ?? ""),
            retailerName: String(r.name ?? ""),
            lat: rLat,
            lng: rLng,
            km,
            transitDays: quote?.days ?? null,
            estimatedCost: quote?.cost ?? null,
            withinRange: !!quote,
          };
        });
      } catch {
        retailerDistances = [];
      }
    }

    return {
      ...base,
      batchCount,
      inventory,
      retailerDistances,
      transitTableVersion,
      dmaxRetailerKm,
    };
  },

  async create(body: WarehouseInput): Promise<Warehouse> {
    const codeUpper = body.code.trim().toUpperCase();
    minStockOverrideMap.set(codeUpper, body.minStock);
    if (body.keeperName || body.keeperId) {
      keeperOverrideMap.set(codeUpper, {
        keeperId: body.keeperId ?? null,
        keeperName: body.keeperName ?? null,
      });
    }

    // OpenAPI CreateWarehouseRequest: code, name, regionId, address, latitude, longitude, providerPlaceId, minimumStockThresholdCartons (additionalProperties: false)
    const payload = {
      code: codeUpper,
      name: body.name.trim(),
      regionId: body.regionId,
      address: body.address.trim(),
      latitude: body.lat,
      longitude: body.lng,
      providerPlaceId: null,
      minimumStockThresholdCartons: Math.round(body.minStock || 0),
    };

    const res = await post<RawWarehouse>("/warehouses", payload);
    const created = rememberWarehouse(
      normalizeWarehouse({ ...payload, ...res }),
    );

    if (
      body.keeperId &&
      created.id &&
      isUuid(body.keeperId) &&
      isUuid(created.id)
    ) {
      try {
        await put(`/users/${body.keeperId}/scope/warehouses/${created.id}`);
      } catch {
        // Ignore if scope endpoint is handled differently
      }
    }

    return created;
  },

  async update(idOrCode: string, body: WarehouseInput): Promise<Warehouse> {
    const codeUpper = body.code.trim().toUpperCase();
    minStockOverrideMap.set(codeUpper, body.minStock);
    keeperOverrideMap.set(codeUpper, {
      keeperId: body.keeperId ?? null,
      keeperName: body.keeperName ?? null,
    });

    const target = await resolveWarehouseId(idOrCode);
    // OpenAPI UpdateWarehouseRequest: name, regionId, address, latitude, longitude, providerPlaceId, minimumStockThresholdCartons (NO code, additionalProperties: false)
    const payload = {
      name: body.name.trim(),
      regionId: body.regionId,
      address: body.address.trim(),
      latitude: body.lat,
      longitude: body.lng,
      providerPlaceId: null,
      minimumStockThresholdCartons: Math.round(body.minStock || 0),
    };

    const res = await put<RawWarehouse>(`/warehouses/${target}`, payload);
    const updated = rememberWarehouse(
      normalizeWarehouse({
        ...payload,
        ...res,
        code: codeUpper,
        id: isUuid(target) ? target : res?.id,
      }),
    );

    if (body.keeperId && isUuid(body.keeperId) && isUuid(target)) {
      try {
        await put(`/users/${body.keeperId}/scope/warehouses/${target}`);
      } catch {
        // Ignore if already assigned
      }
    }

    return updated;
  },

  async updateStatus(idOrCode: string, isActive: boolean): Promise<Warehouse> {
    const target = await resolveWarehouseId(idOrCode);
    // OpenAPI UpdateWarehouseStatusRequest: isActive (additionalProperties: false)
    const payload = { isActive };
    const res = await patch<RawWarehouse>(
      `/warehouses/${target}/status`,
      payload,
    );
    return rememberWarehouse(
      normalizeWarehouse({
        ...res,
        id: isUuid(target) ? target : res?.id,
        code: res?.code ?? idOrCode,
        isActive,
        status: isActive ? "Active" : "Paused",
      }),
    );
  },

  async listKeepers(): Promise<WarehouseKeeperOption[]> {
    try {
      const users = await getAll<{
        id?: string;
        userId?: string;
        name?: string;
        fullName?: string;
        loginName?: string;
        email?: string;
        role?: string;
        roles?: string[];
        scope?: string;
      }>("/users");
      const keepers = users
        .filter((u) => {
          const role = u.role ?? (Array.isArray(u.roles) ? u.roles[0] : "");
          return (
            role === "WarehouseKeeper" ||
            String(role).toLowerCase().includes("keeper") ||
            String(role).toLowerCase().includes("thủ kho")
          );
        })
        .map((u) => ({
          id: String(u.id ?? u.userId ?? u.loginName ?? u.name ?? ""),
          name: String(u.name ?? u.fullName ?? u.loginName ?? ""),
          loginName: u.loginName ?? u.email,
          scope: u.scope,
        }));
      if (keepers.length > 0) return keepers;
    } catch {
      // Fallback to default keepers list when non-Admin or endpoint unavailable
    }
    return [
      { id: "Đỗ Văn Tâm", name: "Đỗ Văn Tâm", scope: "Kho Thới An" },
      { id: "Ngô Thị Lan", name: "Ngô Thị Lan", scope: "Kho Tân Chánh Hiệp" },
      { id: "Bùi Quang Minh", name: "Bùi Quang Minh", scope: "Kho Gò Vấp" },
      { id: "Lý Hoàng Nam", name: "Lý Hoàng Nam", scope: "Kho Thủ Đức" },
      { id: "Trịnh Văn Hậu", name: "Trịnh Văn Hậu", scope: "Kho Củ Chi" },
      { id: "Võ Thanh Hải", name: "Võ Thanh Hải", scope: "Kho Cần Giờ" },
    ];
  },

  async getRetailerMapPoints(): Promise<
    { code: string; name: string; address: string; lat: number; lng: number }[]
  > {
    try {
      const retailers = await getAll<{
        code?: string;
        retailerCode?: string;
        name?: string;
        address?: string;
        lat?: number;
        lng?: number;
        latitude?: number;
        longitude?: number;
      }>("/retailers");
      return retailers.map((r) => ({
        code: String(r.code ?? r.retailerCode ?? ""),
        name: String(r.name ?? ""),
        address: String(r.address ?? ""),
        // Retailer chưa có tọa độ → NaN, bản đồ bỏ qua (không gán vị trí thay thế).
        lat: Number(r.lat ?? r.latitude ?? Number.NaN),
        lng: Number(r.lng ?? r.longitude ?? Number.NaN),
      }));
    } catch {
      return [];
    }
  },
};
