import type { BleDevice, BleService, BleClient } from '@capacitor-community/bluetooth-le';
import { ControlPoint, FtmsResultError } from './control-point.ts';
import {
  FTMS, HEART_RATE, command, hex, opcode, parseBikeData, parseHeartRate, parsePowerRange,
  result, supportsTargetPower, targetPower, validPower,
} from './protocol.ts';
import type { BikeData, PowerRange } from './protocol.ts';

type Bluetooth = Pick<typeof BleClient,
  'initialize' | 'isEnabled' | 'requestLEScan' | 'stopLEScan' | 'connect' |
  'disconnect' | 'getServices' | 'read' | 'write' | 'startNotifications' | 'startEnabledNotifications'>;

export type Role = 'trainer' | 'heart';
type Connection = {
  status: 'idle' | 'connecting' | 'connected' | 'disconnecting' | 'lost' | 'error';
  device?: BleDevice;
  message?: string;
};
type Session = {
  device: BleDevice;
  closing: boolean;
  disconnected?: boolean;
  control?: ControlPoint;
  permissionVersion: number;
  running?: boolean;
};
type Scan = {
  role: Role;
  active: boolean;
  all: boolean;
  devices: BleDevice[];
  error?: string;
};
type HeartReading = { at: number } & (
  { status: 'no-contact' | 'no-value' | 'invalid' } |
  { status: 'live'; value: number }
);
type HeartRate = HeartReading | { status: 'waiting'; at: number };
export type BluetoothState = {
  trainer: Connection;
  heart: Connection;
  scan?: Scan;
  bike?: { values: BikeData; at: number };
  heartRate?: HeartRate;
  control: 'unavailable' | 'locked' | 'ready' | 'reconnect';
  busy: boolean;
  range?: PowerRange;
  target?: number;
  feedback?: { text: string; error?: boolean };
  log: { time: number; message: string }[];
};

const label = { trainer: 'Trainer', heart: 'Pulssensor' };
const service = { trainer: FTMS.service, heart: HEART_RATE.service };
const scanDuration = 10_000;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class BluetoothController {
  private state: BluetoothState = {
    trainer: { status: 'idle' }, heart: { status: 'idle' },
    control: 'unavailable', busy: false, log: [],
  };
  private readonly listeners = new Set<() => void>();
  private readonly sessions: Partial<Record<Role, Session>> = {};
  private scanTimer?: ReturnType<typeof setTimeout>;
  private scanRun?: object;
  private initialization?: Promise<void>;
  private readonly ble: Bluetooth;

  constructor(ble: Bluetooth) {
    this.ble = ble;
  }

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private update(patch: Partial<BluetoothState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  private log(message: string) {
    this.update({ log: [...this.state.log.slice(-99), { time: Date.now(), message }] });
  }

  private async ensureBluetooth() {
    this.initialization ??= this.initialize().catch(error => {
      this.initialization = undefined;
      throw error;
    });
    await this.initialization;
    if (!await this.ble.isEnabled()) throw new Error('Bluetooth in den Einstellungen aktivieren.');
  }

  private async initialize() {
    await this.ble.initialize();
    try {
      await this.ble.startEnabledNotifications(enabled => {
        if (enabled) return;
        if (this.state.scan?.active) void this.stopScan();
        for (const role of ['trainer', 'heart'] as const) {
          const session = this.sessions[role];
          if (!session) continue;
          session.disconnected = true;
          if (!session.closing) this.end(role, session, 'lost', 'Bluetooth wurde deaktiviert.');
        }
      });
    } catch (error) {
      this.log(`Bluetooth-Status · ${errorText(error)}`);
    }
  }

  async scan(role: Role, all = false) {
    if (this.state.scan?.active || this.sessions[role]) return;
    const run = {};
    this.scanRun = run;
    this.update({ scan: { role, all, active: true, devices: [] } });
    try {
      await this.ensureBluetooth();
      if (this.scanRun !== run) return;
      await this.ble.requestLEScan(all ? {} : { services: [service[role]] }, item => {
        const scan = this.state.scan;
        if (this.scanRun !== run || !scan?.active) return;
        const id = item.device.deviceId;
        if (Object.values(this.sessions).some(session => session.device.deviceId === id)) return;
        if (scan.devices.some(device => device.deviceId === id)) return;
        const device = { ...item.device, name: item.localName || item.device.name };
        this.update({ scan: { ...scan, devices: [...scan.devices, device] } });
      });
      if (this.scanRun === run) {
        this.scanTimer = setTimeout(() => void this.stopScan(), scanDuration);
      }
    } catch (error) {
      if (this.scanRun !== run) return;
      const message = errorText(error);
      this.scanRun = undefined;
      const scan = this.state.scan;
      if (scan) this.update({ scan: { ...scan, active: false, error: message } });
      this.log(`${label[role]} · Suche fehlgeschlagen: ${message}`);
    }
  }

  async stopScan(close = false) {
    const scan = this.state.scan;
    if (!scan) return;
    this.scanRun = undefined;
    clearTimeout(this.scanTimer);
    this.update({ scan: close ? undefined : { ...scan, active: false } });
    if (scan.active) {
      try {
        await this.ble.stopLEScan();
      } catch (error) {
        this.log(`Suche beenden · ${errorText(error)}`);
      }
    }
  }

  async connect(role: Role, device: BleDevice) {
    if (this.sessions[role]) return;
    if (Object.values(this.sessions).some(session => session.device.deviceId === device.deviceId)) return;
    const session: Session = { device, closing: false, permissionVersion: 0 };
    this.sessions[role] = session;
    this.update({ [role]: { status: 'connecting', device } });
    await this.stopScan(true);
    const id = device.deviceId;
    const active = () => this.sessions[role] === session && !session.closing;
    const name = device.name || id;

    try {
      await this.ensureBluetooth();
    } catch (error) {
      if (active()) this.end(role, session, 'error', errorText(error));
      return;
    }
    if (!active()) return;

    try {
      await this.ble.connect(id, () => {
        session.disconnected = true;
        if (active()) this.end(role, session, 'lost', 'Bluetooth-Verbindung unterbrochen.');
      }, { timeout: 15_000, skipDescriptorDiscovery: true });
      if (!active()) return;
      const services = await this.ble.getServices(id);
      if (!active()) return;
      this.log(`${label[role]} · ${name} · GATT: ${services.map(item => item.uuid).join(', ') || 'keine Dienste'}`);
      const matching = services.find(item => item.uuid.toLowerCase() === service[role]);
      if (!matching) throw new Error(`${role === 'trainer' ? 'FTMS (1826)' : 'Heart Rate Service (180D)'} fehlt.`);
      this.log(`${label[role]} · Merkmale: ${matching.characteristics.map(item => item.uuid.slice(4, 8).toUpperCase()).join(', ')}`);
      const message = role === 'trainer'
        ? await this.setupTrainer(session, matching)
        : await this.setupPulse(session, matching);
      if (!active()) return;
      this.update({ [role]: { status: 'connected', device, message } });
      this.log(`${label[role]} · ${name} verbunden`);
    } catch (error) {
      if (!active()) return;
      await this.disconnectSession(role, session, 'error', errorText(error));
    }
  }

  private async setupPulse(session: Session, matching: BleService) {
    const item = matching.characteristics.find(value => value.uuid.toLowerCase() === HEART_RATE.measurement);
    if (!item?.properties.notify) throw new Error('Heart Rate Measurement (2A37) fehlt oder sendet keine Notifications.');
    this.update({ heartRate: { status: 'waiting', at: Date.now() } });
    await this.ble.startNotifications(session.device.deviceId, HEART_RATE.service, HEART_RATE.measurement, data => {
      if (this.sessions.heart !== session || session.closing) return;
      this.receiveHeartRate(data);
    });
    if (this.sessions.heart === session && !session.closing) {
      this.log('Pulssensor · Heart Rate Measurement (2A37) abonniert');
    }
    return undefined;
  }

  private receiveHeartRate(data: DataView) {
    const at = Date.now();
    let reading: HeartReading;
    try {
      const value = parseHeartRate(data);
      if (value === undefined) reading = { status: 'no-contact', at };
      else if (value === 0) reading = { status: 'no-value', at };
      else reading = { status: 'live', value, at };
    } catch {
      reading = { status: 'invalid', at };
    }
    if (this.state.heartRate?.status !== reading.status) {
      const description = {
        live: 'Puls empfangen',
        'no-contact': 'Sensor meldet fehlenden Hautkontakt',
        'no-value': 'Sensor meldet 0 bpm',
        invalid: 'Paket unvollständig',
      }[reading.status];
      const flags = data.byteLength ? hex(data.getUint8(0)) : 'fehlen';
      this.log(`Pulssensor · ${description} (2A37, Flags ${flags}, ${data.byteLength} Byte)`);
    }
    this.update({ heartRate: reading });
  }

  private async setupTrainer(session: Session, matching: BleService) {
    const id = session.device.deviceId;
    const active = () => this.sessions.trainer === session && !session.closing;
    const find = (uuid: string) => matching.characteristics.find(item => item.uuid.toLowerCase() === uuid);
    const read = (uuid: string) => this.ble.read(id, FTMS.service, uuid);
    const notifications = (uuid: string, handler: (data: DataView) => void) =>
      this.ble.startNotifications(id, FTMS.service, uuid, data => {
        if (active()) handler(data);
      });
    if (!find(FTMS.bikeData)?.properties.notify) throw new Error('Indoor Bike Data (2AD2) fehlt oder sendet keine Notifications.');

    let partial: BikeData = {};
    let lastPart = 0;
    await notifications(FTMS.bikeData, data => {
      try {
        const { more, values } = parseBikeData(data);
        const now = Date.now();
        partial = { ...(now - lastPart < 1000 ? partial : {}), ...values };
        lastPart = now;
        if (more) return;
        this.update({ bike: { values: partial, at: now } });
        partial = {};
      } catch {
        partial = {};
        this.log('Trainer · Unvollständiges Indoor-Bike-Data-Paket');
      }
    });
    if (!active()) return;

    try {
      if (!find(FTMS.feature)?.properties.read) throw new Error('Fitness Machine Feature (2ACC) ist nicht lesbar.');
      const supported = supportsTargetPower(await read(FTMS.feature));
      if (!active()) return;
      this.log(`Trainer · Target Power ${supported ? 'unterstützt' : 'nicht gemeldet'}`);
      if (!supported) return 'Der Trainer meldet keine Sollleistungssteuerung.';
      const control = find(FTMS.controlPoint);
      if (!control?.properties.indicate || !control.properties.write) {
        throw new Error('Control Point (2AD9) unterstützt Schreiben oder Indications nicht.');
      }
      let range: PowerRange | undefined;
      if (find(FTMS.powerRange)) {
        range = parsePowerRange(await read(FTMS.powerRange));
        if (!active()) return;
        this.log(`Trainer · Leistungsbereich ${range.min}–${range.max} W, Schritt ${range.step} W`);
      } else {
        this.log('Trainer · Kein Leistungsbereich (2AD8) gemeldet');
      }
      const point = new ControlPoint(data => {
        if (!active()) throw new Error('Trainerverbindung unterbrochen.');
        return this.ble.write(id, FTMS.service, FTMS.controlPoint, data);
      });
      await notifications(FTMS.controlPoint, data => point.receive(data));
      if (!active()) return;
      session.control = point;
      if (find(FTMS.status)?.properties.notify) {
        try {
          await notifications(FTMS.status, data => this.trainerStatus(session, data));
        } catch (error) {
          if (active()) this.log(`Trainer · Status-Notifications: ${errorText(error)}`);
        }
      }
      if (active()) this.update({ control: 'locked', range });
      return undefined;
    } catch (error) {
      if (active()) this.log(`Trainer · Steuerung nicht verfügbar: ${errorText(error)}`);
      return errorText(error);
    }
  }

  private trainerStatus(session: Session, data: DataView) {
    if (data.byteLength < 1) return;
    const status = data.getUint8(0);
    if (status === 0x04) session.running = true;
    if (status === 0x02 || status === 0x03) {
      session.running = false;
      this.update({ target: undefined });
    }
    if (status === 0xff || status === 0x01) {
      session.permissionVersion += 1;
      session.running = undefined;
      const text = status === 0xff ? 'Trainer hat die Steuerberechtigung entzogen.' : 'Trainer wurde zurückgesetzt.';
      this.update({ control: session.control?.usable ? 'locked' : 'reconnect', target: undefined, feedback: { text, error: true } });
      this.log(text);
    }
  }

  async disconnect(role: Role) {
    const session = this.sessions[role];
    if (!session || session.closing || this.state[role].status !== 'connected') return;
    await this.disconnectSession(role, session, 'idle', 'Verbindung getrennt.');
  }

  private async disconnectSession(role: Role, session: Session, status: 'idle' | 'error', message: string) {
    session.closing = true;
    session.control?.close('Trainerverbindung wird getrennt.');
    this.update({ ...this.reset(role), [role]: { status: 'disconnecting', device: session.device } });
    try {
      await this.ble.disconnect(session.device.deviceId);
    } catch (error) {
      this.log(`${label[role]} · BLE-Trennung: ${errorText(error)}`);
      if (status === 'idle' && !session.disconnected) {
        // Keep a failed manual disconnect retryable.
        session.closing = false;
        this.update({
          ...(role === 'trainer' ? { control: 'reconnect' } as const : {}),
          [role]: { status: 'connected', device: session.device, message: errorText(error) },
        });
        return;
      }
    }
    this.end(role, session, status, message);
  }

  private reset(role: Role): Partial<BluetoothState> {
    return role === 'trainer'
      ? { bike: undefined, range: undefined, control: 'unavailable', busy: false, target: undefined, feedback: undefined }
      : { heartRate: undefined };
  }

  private end(role: Role, session: Session, status: 'idle' | 'lost' | 'error', message: string) {
    delete this.sessions[role];
    session.control?.close(message);
    this.update({ ...this.reset(role), [role]: { status, device: session.device, message } });
    this.log(`${label[role]} · ${message}`);
  }

  async enableControl() {
    if (this.state.control !== 'locked') return;
    await this.runCommand('Steuerung wird angefordert …', async send => {
      await send(command(opcode.request), 'Request Control');
      return { control: 'ready', feedback: { text: 'Steuerung freigegeben (0x01).' } };
    });
  }

  async setPower(watts: number, stillRequested = () => true) {
    if (this.state.control !== 'ready' || !validPower(watts, this.state.range)) return;
    await this.runCommand(`${watts} W werden angefordert …`, async (send, session) => {
      if (!session.running) {
        try {
          await send(command(opcode.start), 'Start/Resume');
        } catch (error) {
          if (!(error instanceof FtmsResultError)) throw error;
          if (error.code !== result.unsupported && !(error.code === result.failed && session.running)) {
            throw error;
          }
        }
        session.running = true;
      }
      // A pause or new target can supersede this request during Start/Resume.
      if (!stillRequested()) return {};
      await send(targetPower(watts), `Set Target Power · ${watts} W`);
      return { target: watts, feedback: { text: `${watts} W vom Trainer bestätigt (0x01).` } };
    });
  }

  async stop() {
    if (this.state.control !== 'ready') return;
    await this.runCommand('Stopp wird angefordert …', async (send, session) => {
      await send(command(opcode.stop, 0x01), 'Stop');
      session.running = false;
      return { target: undefined, feedback: { text: 'Stopp vom Trainer bestätigt (0x01).' } };
    });
    if (this.state.feedback?.error && this.state.control === 'ready') {
      this.update({ control: 'reconnect' });
    }
  }

  private async runCommand(
    waiting: string,
    run: (send: (data: DataView, label: string) => Promise<void>, session: Session) => Promise<Partial<BluetoothState>>,
  ) {
    const session = this.sessions.trainer;
    const point = session?.control;
    if (!session || !point || session.closing || !point.usable || this.state.busy ||
      this.state.trainer.status !== 'connected') return;
    const permissionVersion = session.permissionVersion;
    const connected = () => this.sessions.trainer === session && !session.closing;
    const hasPermission = () => connected() && permissionVersion === session.permissionVersion;
    this.update({ busy: true, feedback: { text: waiting } });

    try {
      const patch = await run(async (data, name) => {
        if (!hasPermission()) throw new Error('Trainersteuerung wurde unterbrochen.');
        await point.send(data, name, message => this.log(message));
        if (!hasPermission()) throw new Error('Trainersteuerung wurde unterbrochen.');
      }, session);
      if (hasPermission()) this.update(patch);
    } catch (error) {
      if (!connected()) return;
      const text = errorText(error);
      this.log(`Trainer · ${text}`);
      if (!point.usable) {
        this.update({ control: 'reconnect', target: undefined, feedback: { text: `${text} Trainer neu verbinden.`, error: true } });
      } else if (hasPermission()) {
        if (error instanceof FtmsResultError && error.code === result.noControl) {
          session.running = undefined;
          this.update({ control: 'locked', target: undefined });
        }
        this.update({ feedback: { text, error: true } });
      }
    } finally {
      if (connected()) this.update({ busy: false });
    }
  }
}
