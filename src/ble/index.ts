import { BleClient } from '@capacitor-community/bluetooth-le';
import { BluetoothController } from './bluetooth.ts';

export const bluetooth = new BluetoothController(BleClient);
export type { BleDevice } from '@capacitor-community/bluetooth-le';
export type { BluetoothState, Role } from './bluetooth.ts';
export { validPower } from './protocol.ts';
