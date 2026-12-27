import type { BluetoothController, BluetoothState } from './bluetooth.ts'
import { validPower } from './protocol.ts'
import type { PowerRange } from './protocol.ts'

type Trainer = Pick<BluetoothController, 'getSnapshot' | 'enableControl' | 'setPower' | 'stop'>

export function ergWatts(target: number, range?: PowerRange) {
  if (!range) return validPower(target) ? target : undefined
  const { min, max, step } = range
  if (target < min || target > max) return undefined
  const steps = Math.min(Math.round((target - min) / step), Math.floor((max - min) / step))
  const watts = min + steps * step
  return validPower(watts, range) ? watts : undefined
}

// One controller per workout. Only an explicit start can acquire control.
// While an indication is outstanding, keep only the latest target.
export class Erg {
  private readonly trainer: Trainer
  private readonly warn: (message: string) => void
  private desired?: number
  private pending?: Promise<void>
  private stopping?: Promise<void>
  private engaged = false
  private connection?: BluetoothState['trainer']

  constructor(trainer: Trainer, warn: (message: string) => void) {
    this.trainer = trainer
    this.warn = warn
  }

  start(target: number) {
    if (this.pending || this.stopping || this.connection) return
    const state = this.trainer.getSnapshot()
    if (state.trainer.status !== 'connected' || !['locked', 'ready'].includes(state.control)) return
    this.connection = state.trainer
    this.update(target)
  }

  update(target: number) {
    if (!this.connection || this.stopping) return
    const state = this.trainer.getSnapshot()
    this.desired = ergWatts(target, state.range)
    if (this.desired === undefined) {
      this.fail('Sollleistung außerhalb des Rollenbereichs.')
      return
    }
    if (this.pending) return
    if (this.engaged && (state.control !== 'ready' || state.target === undefined)) {
      this.fail('Steuerung unterbrochen.')
      return
    }
    if (this.engaged && state.target === this.desired) return
    this.pending = this.send().finally(() => { this.pending = undefined })
  }

  private async send() {
    const trainer = this.trainer
    if (!this.engaged && trainer.getSnapshot().control === 'locked') await trainer.enableControl()
    while (this.desired !== undefined) {
      const state = trainer.getSnapshot()
      if (state.trainer !== this.connection || state.control !== 'ready' || state.busy) {
        this.fail(state.feedback?.text ?? 'Keine Steuerfreigabe.')
        return
      }
      const watts = this.desired
      this.engaged = true
      await trainer.setPower(watts, () => this.desired === watts)
      if (this.desired === undefined) return
      const result = trainer.getSnapshot()
      if (this.desired !== watts && result.control === 'ready' && !result.feedback?.error) continue
      if (result.target !== watts || result.feedback?.error) {
        this.fail(result.feedback?.text ?? 'Sollleistung nicht bestätigt.')
        return
      }
      return
    }
  }

  private fail(reason: string) {
    this.warn('ERG aus · ' + reason)
    void this.stop()
  }

  stop(): Promise<void> {
    if (this.stopping) return this.stopping
    if (!this.connection) return Promise.resolve()
    this.desired = undefined
    this.stopping = this.finish().finally(() => {
      this.stopping = undefined
      this.connection = undefined
      this.engaged = false
    })
    return this.stopping
  }

  private async finish() {
    await this.pending
    if (!this.engaged) return
    const state = this.trainer.getSnapshot()
    if (state.trainer === this.connection && state.control === 'ready') {
      await this.trainer.stop()
      const result = this.trainer.getSnapshot()
      if (result.control === 'ready' && !result.feedback?.error && result.target === undefined) return
    }
    this.warn('ERG-Stopp nicht bestätigt. Bitte Rolle prüfen und neu verbinden.')
  }
}
