/**
 * Dịch vụ vị trí VietMap:
 *  - forwardGeocode: địa chỉ → tọa độ  (Search v4 → Place v4). Chỉ gọi khi người dùng bấm "Định vị".
 *  - reverseGeocode: tọa độ → địa chỉ (Reverse v4). Gọi khi người dùng chọn điểm trên bản đồ.
 *
 * Không có dữ liệu dự phòng: khi dịch vụ không trả kết quả thì trả về rỗng/null,
 * khi dịch vụ lỗi thì ném lỗi để giao diện giữ nguyên dữ liệu người dùng đã nhập.
 * Kết quả giống nhau được dùng lại để tránh gọi trùng.
 */

import { graphql } from '../api/graphql';

const CACHE_LIMIT = 100;
/** Độ chính xác tọa độ dùng trong toàn bộ Portal (≈ 11 m). */
const COORD_DECIMALS = 4;

export class GeocodingError extends Error {
  constructor(message = 'Dịch vụ định vị tạm thời không khả dụng.') {
    super(message);
    this.name = 'GeocodingError';
  }
}

export function roundCoord(value: number): number {
  const f = 10 ** COORD_DECIMALS;
  return Math.round(value * f) / f;
}

export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  const la = Number(lat);
  const ln = Number(lng);
  return (
    lat !== null && lat !== undefined && lat !== '' &&
    lng !== null && lng !== undefined && lng !== '' &&
    Number.isFinite(la) && Number.isFinite(ln) &&
    !(la === 0 && ln === 0) &&
    Math.abs(la) <= 90 && Math.abs(ln) <= 180
  );
}

const cache = new Map<string, Promise<unknown>>();

/** Gộp các yêu cầu giống nhau (đang chạy hoặc đã thành công); lỗi thì không lưu để có thể thử lại. */
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit) return hit as Promise<T>;
  const promise = load().catch((err) => {
    cache.delete(key);
    throw err;
  });
  cache.set(key, promise);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return promise;
}

/**
 * Tọa độ → địa chỉ. Trả về '' khi VietMap không có địa chỉ tại điểm này.
 * @throws GeocodingError khi dịch vụ lỗi / chưa cấu hình.
 */
export function reverseGeocode(lat: number, lng: number): Promise<string> {
  if (!isValidCoordinate(lat, lng)) return Promise.resolve('');
  const la = roundCoord(Number(lat));
  const ln = roundCoord(Number(lng));
  return cached(`reverse:${la},${ln}`, async () => {
    try {
      const { coordinateAddress } = await graphql<{ coordinateAddress: string }>(
        'query CoordinateAddress($lat: Decimal!, $lng: Decimal!) { coordinateAddress(lat: $lat, lng: $lng) }',
        { lat: la, lng: ln },
      );
      return coordinateAddress;
    } catch {
      throw new GeocodingError();
    }
  });
}

/**
 * Địa chỉ → tọa độ của kết quả phù hợp nhất. Trả về null khi không tìm thấy.
 * @throws GeocodingError khi dịch vụ lỗi / chưa cấu hình.
 */
export function forwardGeocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const q = address.trim();
  if (!q) return Promise.resolve(null);
  return cached(`forward:${q.toLowerCase()}`, async () => {
    try {
      const { addressCoordinates } = await graphql<{ addressCoordinates: { lat: number; lng: number } | null }>(
        'query AddressCoordinates($address: String!) { addressCoordinates(address: $address) { lat lng } }',
        { address: q },
      );
      if (!addressCoordinates || !isValidCoordinate(addressCoordinates.lat, addressCoordinates.lng)) return null;
      return { lat: roundCoord(addressCoordinates.lat), lng: roundCoord(addressCoordinates.lng) };
    } catch {
      throw new GeocodingError();
    }
  });
}

/**
 * Chỉ chấp nhận kết quả của yêu cầu mới nhất: phản hồi chậm của lần chọn trước
 * không được ghi đè lựa chọn mới hơn.
 */
export function createLatestGuard() {
  let current = 0;
  return {
    next(): number {
      current += 1;
      return current;
    },
    isLatest(id: number): boolean {
      return id === current;
    },
  };
}
