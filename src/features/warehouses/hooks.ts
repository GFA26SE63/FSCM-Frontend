import { listWarehouseOptions } from '@/shared/api/directoryReads';
import type { WarehouseFilterOption } from './components/WarehouseRegionFilters';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiMutation } from '@/shared/hooks';
import { listWarehouseKeeperNames, warehouseApi } from './api';
import type { CreateRegionInput, UpdateRegionInput, WarehouseInput } from './types';

export const useRegions = (includeInactive = true, enabled = true) =>
  useQuery({
    queryKey: ['warehouses', 'regions', includeInactive],
    queryFn: () => warehouseApi.listRegions(includeInactive),
    enabled,
  });

export const useRegion = (id: string) =>
  useQuery({
    queryKey: ['warehouses', 'region', id],
    queryFn: () => warehouseApi.getRegion(id),
    enabled: !!id,
  });

export function useCreateRegion() {
  const qc = useQueryClient();
  return useApiMutation((input: CreateRegionInput) => warehouseApi.createRegion(input), {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses', 'regions'] });
    },
  });
}

export function useUpdateRegion() {
  const qc = useQueryClient();
  return useApiMutation(({ id, input }: { id: string; input: UpdateRegionInput }) =>
      warehouseApi.updateRegion(id, input),
    {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses', 'regions'] });
    },
  });
}

export function useUpdateRegionStatus() {
  const qc = useQueryClient();
  return useApiMutation(({ id, isActive }: { id: string; isActive: boolean }) =>
      warehouseApi.updateRegionStatus(id, isActive),
    {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses', 'regions'] });
    },
  });
}

export const useWarehouseFilterOptions = () =>
  useQuery({ queryKey: ['warehouses', 'filter-options'], queryFn: () => listWarehouseOptions<WarehouseFilterOption>(true) });

export const useWarehouses = () =>
  useQuery({ queryKey: ['warehouses', 'list'], queryFn: () => warehouseApi.list() });

export const useWarehouseKeeperNames = (enabled = true) =>
  useQuery({ queryKey: ['warehouses', 'keeper-names'], queryFn: listWarehouseKeeperNames, enabled });

export const useWarehouse = (code: string, canViewInventory = true) =>
  useQuery({
    queryKey: ['warehouses', 'detail', code, canViewInventory],
    queryFn: () => warehouseApi.get(code, canViewInventory),
    enabled: !!code,
  });

export const useWarehouseKeepers = (enabled = true) =>
  useQuery({
    queryKey: ['warehouses', 'keepers'],
    queryFn: warehouseApi.listKeepers,
    enabled,
  });

export const useRetailerMapPoints = (enabled = true) =>
  useQuery({
    queryKey: ['warehouses', 'retailer-map-points'],
    queryFn: warehouseApi.getRetailerMapPoints,
    enabled,
  });

export function useCreateWarehouse() {
  const qc = useQueryClient();
  return useApiMutation((body: WarehouseInput) => warehouseApi.create(body), {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses'] });
    },
  });
}

export function useUpdateWarehouse() {
  const qc = useQueryClient();
  return useApiMutation(({ code, body }: { code: string; body: WarehouseInput }) =>
      warehouseApi.update(code, body),
    {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses'] });
    },
  });
}

export function useUpdateWarehouseStatus() {
  const qc = useQueryClient();
  return useApiMutation(({ code, isActive }: { code: string; isActive: boolean }) =>
      warehouseApi.updateStatus(code, isActive),
    {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses'] });
    },
  });
}

export const useWarehousePalletCount = (warehouseId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: ['warehouses', 'pallet-count', warehouseId],
    queryFn: () => warehouseApi.palletCount(warehouseId!),
    enabled: enabled && !!warehouseId,
  });
