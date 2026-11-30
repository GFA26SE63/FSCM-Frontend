import { graphql } from './graphql';

const regionFields = 'id code name description isActive createdAt updatedAt';
const groupFields = 'id regionId regionCode regionName code name isActive createdAt updatedAt';

export async function listRegionReads<T>(includeInactive = false): Promise<T[]> {
  const result = await graphql<{ regionReads: T[] }>(`
    query RegionReads($includeInactive: Boolean!) {
      regionReads(includeInactive: $includeInactive) { ${regionFields} }
    }
  `, { includeInactive });
  return result.regionReads;
}

export async function getRegionRead<T>(id: string): Promise<T> {
  const result = await graphql<{ regionRead: T }>(`
    query RegionRead($id: UUID!) { regionRead(id: $id) { ${regionFields} } }
  `, { id });
  return result.regionRead;
}

export async function listSalesGroupReads<T>({ regionId, includeInactive = false }: { regionId?: string; includeInactive?: boolean } = {}): Promise<T[]> {
  const result = await graphql<{ salesGroupReads: T[] }>(`
    query SalesGroupReads($regionId: UUID, $includeInactive: Boolean!) {
      salesGroupReads(regionId: $regionId, includeInactive: $includeInactive) { ${groupFields} }
    }
  `, { regionId, includeInactive });
  return result.salesGroupReads;
}

export async function getSalesGroupRead<T>(id: string): Promise<T> {
  const result = await graphql<{ salesGroupRead: T }>(`
    query SalesGroupRead($id: UUID!) { salesGroupRead(id: $id) { ${groupFields} } }
  `, { id });
  return result.salesGroupRead;
}

export async function listSalesMembershipReads<T>({ salesGroupId, userId, includeInactive = false }: { salesGroupId?: string; userId?: string; includeInactive?: boolean } = {}): Promise<T[]> {
  const result = await graphql<{ salesMembershipReads: T[] }>(`
    query SalesMembershipReads($salesGroupId: UUID, $userId: UUID, $includeInactive: Boolean!) {
      salesMembershipReads(salesGroupId: $salesGroupId, userId: $userId, includeInactive: $includeInactive) {
        id salesGroupId salesGroupCode userId userEmail userFullName assignedAt unassignedAt isActive
      }
    }
  `, { salesGroupId, userId, includeInactive });
  return result.salesMembershipReads;
}

export async function listRetailerAssignmentReads<T>({ salesGroupId, retailerId, includeInactive = false }: { salesGroupId?: string; retailerId?: string; includeInactive?: boolean } = {}): Promise<T[]> {
  const result = await graphql<{ retailerAssignmentReads: T[] }>(`
    query RetailerAssignmentReads($salesGroupId: UUID, $retailerId: UUID, $includeInactive: Boolean!) {
      retailerAssignmentReads(salesGroupId: $salesGroupId, retailerId: $retailerId, includeInactive: $includeInactive) {
        id retailerId retailerCode retailerName address contactName phone retailerType storeSizeSquareMeters
        salesGroupId salesGroupCode assignedAt unassignedAt isActive
      }
    }
  `, { salesGroupId, retailerId, includeInactive });
  return result.retailerAssignmentReads;
}

export async function listWarehouseOptions<T>(includeInactive = false): Promise<T[]> {
  const data = await graphql<{ entities: { warehouseProfiles: (T & { isActive: boolean })[] } }>(`
    query WarehouseOptions($includeInactive: Boolean!) {
      entities { warehouseProfiles(includeInactive: $includeInactive) { id code name regionId isActive keepers { userId fullName email } } }
    }
  `, { includeInactive });
  return data.entities.warehouseProfiles.map((row) => ({ ...row, status: row.isActive ? 'Active' : 'Paused' }));
}

export async function listUserOptions<T>(role?: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const data = await graphql<{ entities: { userReads: { items: T[]; totalCount: number } } }>(`
      query UserOptions($role: String, $page: Int!) {
        entities { userReads(role: $role, page: $page, pageSize: 50, sort: "asc") {
          items { id email fullName role isActive }
          totalCount
        } }
      }
    `, { role, page });
    const result = data.entities.userReads;
    items.push(...result.items);
    if (!result.items.length || items.length >= result.totalCount) return items;
  }
}

export async function listRetailerLocations() {
  type Location = { id: string; code: string; name: string; address: string | null; latitude: number | null; longitude: number | null };
  const items: Location[] = [];
  for (let page = 1; ; page++) {
    const data = await graphql<{ entities: { retailerProfiles: { items: Location[]; totalCount: number } } }>(`
      query RetailerLocations($page: Int!) {
        entities { retailerProfiles(page: $page, pageSize: 50) {
          items { id code name address latitude longitude }
          totalCount
        } }
      }
    `, { page });
    const result = data.entities.retailerProfiles;
    items.push(...result.items);
    if (!result.items.length || items.length >= result.totalCount) return items;
  }
}
