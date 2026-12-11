const uuid = (id: string) => `0000${id}-0000-1000-8000-00805f9b34fb`;

export const FTMS = {
  service: uuid('1826'),
  feature: uuid('2acc'),
  bikeData: uuid('2ad2'),
  powerRange: uuid('2ad8'),
  controlPoint: uuid('2ad9'),
  status: uuid('2ada'),
};

export const HEART_RATE = { service: uuid('180d'), measurement: uuid('2a37') };
export const opcode = { request: 0x00, power: 0x05, start: 0x07, stop: 0x08 };
export const result = { success: 0x01, unsupported: 0x02, failed: 0x04, noControl: 0x05 };

export type BikeData = { watts?: number; cadence?: number };
export type PowerRange = { min: number; max: number; step: number };

export function parseBikeData(data: DataView): { more: boolean; values: BikeData } {
  const flags = data.getUint16(0, true);
  const more = (flags & 1) !== 0;
  let offset = more ? 2 : 4;
  const values: BikeData = {};
  // FTMS 4.9: optional fields appear in flag order, with distances and energy
  // taking three and five bytes respectively.
  const lengths = [2, 2, 2, 3, 2, 2, 2, 5, 1, 1, 2, 2];
  for (const [index, length] of lengths.entries()) {
    const bit = index + 1;
    if ((flags & (1 << bit)) === 0) continue;
    if (bit === 2) values.cadence = data.getUint16(offset, true) / 2;
    if (bit === 6) values.watts = data.getInt16(offset, true);
    offset += length;
  }
  if (offset > data.byteLength) throw new RangeError('Indoor Bike Data ist unvollständig.');
  return { more, values };
}

export function parseHeartRate(data: DataView): number | undefined {
  const flags = data.getUint8(0);
  const bpm = flags & 1 ? data.getUint16(1, true) : data.getUint8(1);
  // A sensor reporting contact support may also report that contact was lost.
  return (flags & 0x06) === 0x04 ? undefined : bpm;
}

export function supportsTargetPower(data: DataView): boolean {
  return (data.getUint32(4, true) & (1 << 3)) !== 0;
}

export function parsePowerRange(data: DataView): PowerRange {
  const range = {
    min: data.getInt16(0, true),
    max: data.getInt16(2, true),
    step: data.getUint16(4, true),
  };
  if (range.min > range.max || range.step === 0) {
    throw new RangeError('Ungültiger FTMS-Leistungsbereich.');
  }
  return range;
}

export function validPower(watts: number, range?: PowerRange): boolean {
  return Number.isInteger(watts) && watts >= 0 && watts <= 32767 &&
    (!range || (watts >= range.min && watts <= range.max && (watts - range.min) % range.step === 0));
}

export function command(...bytes: number[]): DataView {
  return new DataView(Uint8Array.from(bytes).buffer);
}

export function targetPower(watts: number): DataView {
  const data = command(opcode.power, 0, 0);
  data.setInt16(1, watts, true);
  return data;
}

export function hex(value: number): string {
  return `0x${value.toString(16).padStart(2, '0').toUpperCase()}`;
}
