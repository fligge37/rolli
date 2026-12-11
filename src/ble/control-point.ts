import { hex, result } from './protocol.ts';

const description: Record<number, string> = {
  1: 'Bestätigt',
  2: 'Befehl nicht unterstützt',
  3: 'Ungültiger Parameter',
  4: 'Ausführung fehlgeschlagen',
  5: 'Keine Steuerberechtigung',
};

export class FtmsResultError extends Error {
  readonly code: number;

  constructor(code: number, label: string) {
    super(`${label} · ${description[code] ?? 'Unbekannter FTMS-Ergebniscode'} (${hex(code)}).`);
    this.code = code;
  }
}

type PendingCommand = {
  opcode: number;
  resolve: (code: number) => void;
  reject: (error: Error) => void;
};

export class ControlPoint {
  private pending?: PendingCommand;
  private unavailable = false;
  readonly write: (data: DataView) => Promise<void>;
  readonly timeoutMs: number;

  constructor(write: (data: DataView) => Promise<void>, timeoutMs = 5500) {
    this.write = write;
    this.timeoutMs = timeoutMs;
  }

  get usable() {
    return !this.unavailable;
  }

  receive(data: DataView): void {
    if (data.byteLength < 3 || data.getUint8(0) !== 0x80) return;
    if (this.pending?.opcode === data.getUint8(1)) this.pending.resolve(data.getUint8(2));
  }

  close(reason: string): void {
    this.unavailable = true;
    this.pending?.reject(new Error(reason));
  }

  async send(data: DataView, label: string, report: (message: string) => void): Promise<void> {
    if (!this.usable) throw new Error('Trainer für weitere Befehle neu verbinden.');
    if (this.pending) throw new Error('Ein Trainerbefehl läuft bereits.');
    const requested = data.getUint8(0);
    const indication = new Promise<number>((resolve, reject) => {
      this.pending = { opcode: requested, resolve, reject };
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const write = Promise.resolve().then(() => this.write(data));
      const reply = write.then(() => {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Keine FTMS-Antwort erhalten.')), this.timeoutMs);
        });
        return Promise.race([indication, timeout]).finally(() => clearTimeout(timer));
      });
      const [, code] = await Promise.all([indication, reply]);
      report(`${label} ${hex(requested)} · ${description[code] ?? 'Unbekannter Ergebniscode'} (${hex(code)})`);
      if (code !== result.success) throw new FtmsResultError(code, label);
    } catch (error) {
      // After an ambiguous write or timeout, a late reply could match a new
      // request with the same opcode. Only a fresh connection can reuse it.
      if (!(error instanceof FtmsResultError)) this.unavailable = true;
      throw error;
    } finally {
      clearTimeout(timer);
      this.pending = undefined;
    }
  }
}
