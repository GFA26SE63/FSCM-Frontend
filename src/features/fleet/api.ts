import { fetchFleetPage, type FleetKind } from './fleetGraphql';
import { listWarehouseOptions } from '@/shared/api/directoryReads';
import { patch, post, put } from '@/shared/api/http';
import { ApiError } from '@/shared/api/errors';

import type {
  CreateDriverInput,
  CreateVehicleInput,
  Driver,
  SetActiveInput,
  UpdateDriverInput,
  UpdateRecord,
  UpdateVehicleInput,
  Vehicle,
  WarehouseOption,
} from './types';

async function loadFleet<T extends Vehicle | Driver>(kind: FleetKind): Promise<T[]> {
  const rows: T[] = [];
  let after: string | undefined;
  for (;;) {
    const result = await fetchFleetPage<T>({ kind, size: 50, after });
    rows.push(...result.rows);
    if (!result.pageInfo.hasNextPage) return rows;
    const next = result.pageInfo.endCursor;
    if (!next || next === after) throw new Error('Invalid fleet cursor.');
    after = next;
  }
}

const vehicles = () => loadFleet<Vehicle>('vehicles');
const drivers = () => loadFleet<Driver>('drivers');

export const fleetApi = {
  vehicles,
  drivers,

  vehicle: async (id: string): Promise<Vehicle> => {
    const items = await vehicles();
    const item = items.find((vehicle) => vehicle.id === id);

    if (!item) {
      throw new ApiError(404, 'Không tìm thấy xe');
    }

    return item;
  },

  driver: async (id: string): Promise<Driver> => {
    const items = await drivers();
    const item = items.find((driver) => driver.id === id);

    if (!item) {
      throw new ApiError(404, 'Không tìm thấy tài xế');
    }

    return item;
  },

  createVehicle: (input: CreateVehicleInput) =>
    post<Vehicle>('/deliveries/vehicles', input),

  updateVehicle: ({
    id,
    input,
  }: UpdateRecord<UpdateVehicleInput>) =>
    put<Vehicle>(
      `/deliveries/vehicles/${encodeURIComponent(id)}`,
      input,
    ),

  setVehicleActive: ({ id, isActive }: SetActiveInput) =>
    patch<Vehicle>(
      `/deliveries/vehicles/${encodeURIComponent(id)}/status`,
      { isActive },
    ),

  createDriver: (input: CreateDriverInput) =>
    post<Driver>('/deliveries/drivers', input),

  updateDriver: ({
    id,
    input,
  }: UpdateRecord<UpdateDriverInput>) =>
    put<Driver>(
      `/deliveries/drivers/${encodeURIComponent(id)}`,
      input,
    ),

  setDriverActive: ({ id, isActive }: SetActiveInput) =>
    patch<Driver>(
      `/deliveries/drivers/${encodeURIComponent(id)}/status`,
      { isActive },
    ),

  warehouses: () => listWarehouseOptions<WarehouseOption>(true),
};