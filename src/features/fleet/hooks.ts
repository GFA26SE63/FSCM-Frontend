import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks';

import { fleetApi } from './api';
import { fetchFleetCount, fetchFleetPage, type FleetKind, type FleetPageQuery } from './fleetGraphql';
import type { Driver, Vehicle } from './types';

function useFleetAccess() {
  const { user } = useAuth();

  return {
    ownerId: user?.id,
    allowed: can(user, 'fleet.manage'),
  };
}

/** Cursor-paginated vehicles/drivers via GraphQL (server-side search, filter, sort). */
export function useFleetPage<T extends Vehicle | Driver>(q: FleetPageQuery) {
  const { ownerId, allowed } = useFleetAccess();

  return useQuery({
    queryKey: ['fleet', ownerId, 'page', q] as const,
    queryFn: () => fetchFleetPage<T>(q),
    enabled: allowed,
    placeholderData: (previous, previousQuery) => {
      if (previousQuery && previousQuery.queryKey[1] === ownerId && previousQuery.queryKey[3].kind === q.kind) {
        return previous;
      }
    },
    retry: false,
    staleTime: 15_000,
  });
}

/** Unfiltered total for a tab badge. */
export function useFleetCount(kind: FleetKind) {
  const { ownerId, allowed } = useFleetAccess();

  return useQuery({
    queryKey: ['fleet', ownerId, 'count', kind],
    queryFn: () => fetchFleetCount(kind),
    enabled: allowed,
    retry: false,
    staleTime: 15_000,
  });
}

export function useVehicles() {
  const { ownerId, allowed } = useFleetAccess();

  return useQuery({
    queryKey: ['fleet', ownerId, 'vehicles'],
    queryFn: fleetApi.vehicles,
    enabled: allowed,
    retry: false,
    gcTime: 0,
  });
}

export function useDrivers() {
  const { ownerId, allowed } = useFleetAccess();

  return useQuery({
    queryKey: ['fleet', ownerId, 'drivers'],
    queryFn: fleetApi.drivers,
    enabled: allowed,
    retry: false,
    gcTime: 0,
  });
}

export function useVehicle(id: string, enabled = true) {
  const { ownerId, allowed } = useFleetAccess();

  return useQuery({
    queryKey: ['fleet', ownerId, 'vehicle', id],
    queryFn: () => fleetApi.vehicle(id),
    enabled: allowed && enabled && Boolean(id),
    retry: false,
    gcTime: 0,
  });
}

export function useDriver(id: string, enabled = true) {
  const { ownerId, allowed } = useFleetAccess();

  return useQuery({
    queryKey: ['fleet', ownerId, 'driver', id],
    queryFn: () => fleetApi.driver(id),
    enabled: allowed && enabled && Boolean(id),
    retry: false,
    gcTime: 0,
  });
}

export function useFleetWarehouses(enabled = true) {
  const { ownerId, allowed } = useFleetAccess();

  return useQuery({
    queryKey: ['fleet', ownerId, 'warehouses'],
    queryFn: fleetApi.warehouses,
    enabled: allowed && enabled,
    retry: false,
    gcTime: 0,
  });
}

export const useCreateVehicle = () =>
  useApiMutation(fleetApi.createVehicle, {
    permission: 'fleet.manage',
    success: (item) => `Đã thêm xe ${item.plateNumber}.`,
  });

export const useUpdateVehicle = () =>
  useApiMutation(fleetApi.updateVehicle, {
    permission: 'fleet.manage',
    success: (item) => `Đã cập nhật xe ${item.plateNumber}.`,
  });

export const useSetVehicleActive = () =>
  useApiMutation(fleetApi.setVehicleActive, {
    permission: 'fleet.manage',
    success: (item) =>
      `Đã ${item.isActive ? 'kích hoạt' : 'ngừng hoạt động'} xe ${item.plateNumber}.`,
  });

export const useCreateDriver = () =>
  useApiMutation(fleetApi.createDriver, {
    permission: 'fleet.manage',
    success: (item) => `Đã thêm tài xế ${item.fullName}.`,
  });

export const useUpdateDriver = () =>
  useApiMutation(fleetApi.updateDriver, {
    permission: 'fleet.manage',
    success: (item) => `Đã cập nhật tài xế ${item.fullName}.`,
  });

export const useSetDriverActive = () =>
  useApiMutation(fleetApi.setDriverActive, {
    permission: 'fleet.manage',
    success: (item) =>
      `Đã ${item.isActive ? 'kích hoạt' : 'ngừng hoạt động'} tài xế ${item.fullName}.`,
  });
