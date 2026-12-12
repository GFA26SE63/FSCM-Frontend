import type { DeliveryWaveEdit } from './types';

export function splitDeliveryWave(wave: DeliveryWaveEdit): DeliveryWaveEdit[] {
  const first = wave.lines.map(line => ({ ...line, quantity: Math.ceil(line.quantity / 2) }));
  const second = wave.lines.map(line => ({ ...line, quantity: Math.floor(line.quantity / 2) })).filter(line => line.quantity > 0);
  if (!second.length) return [{ ...wave, lines: first }];
  return [{ ...wave, lines: first }, { ...wave, lines: second }];
}
