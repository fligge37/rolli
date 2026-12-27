import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { BluetoothController } from '../src/ble/bluetooth.ts'
import { Erg, ergWatts } from '../src/ble/erg.ts'
import { command, FTMS, opcode, result } from '../src/ble/protocol.ts'

async function setup() {
  const commands = []
  const warnings = []
  const notifications = new Map()
  let disconnect
  const ack = (op, code = result.success) => notifications.get(FTMS.controlPoint)(command(0x80, op, code))
  const ble = {
    initialize: async () => {},
    isEnabled: async () => true,
    startEnabledNotifications: async () => {},
    connect: async (_, callback) => { disconnect = callback },
    getServices: async () => [{
      uuid: FTMS.service,
      characteristics: [
        { uuid: FTMS.feature, properties: { read: true } },
        { uuid: FTMS.bikeData, properties: { notify: true } },
        { uuid: FTMS.controlPoint, properties: { write: true, indicate: true } },
        { uuid: FTMS.status, properties: { notify: true } },
      ],
    }],
    read: async () => command(0, 0, 0, 0, 8, 0, 0, 0),
    startNotifications: async (_, __, uuid, callback) => notifications.set(uuid, callback),
    write: async (_, __, ___, data) => {
      commands.push([...new Uint8Array(data.buffer)])
      ble.reply(data.getUint8(0))
    },
    reply: ack,
  }
  const trainer = new BluetoothController(ble)
  const connect = () => trainer.connect('trainer', { deviceId: 'trainer' })
  await connect()
  const erg = new Erg(trainer, text => warnings.push(text))
  return { erg, trainer, commands, warnings, ble, ack, disconnect, connect, notifications }
}

test('ERG respektiert Schrittweite und Grenzen der Rolle', () => {
  const range = { min: 51, max: 200, step: 5 }
  assert.equal(ergWatts(100, range), 101)
  assert.equal(ergWatts(200, range), 196)
  assert.equal(ergWatts(201, range), undefined)
  assert.equal(ergWatts(30, range), undefined)
  assert.equal(ergWatts(0), 0)
})

test('ERG startet nur explizit, folgt geänderten Wattwerten und stoppt bei Pause und Ende', async () => {
  const { erg, trainer, commands, warnings } = await setup()
  erg.update(50)
  assert.deepEqual(commands, [])
  erg.start(100)
  await flush()
  erg.update(100)
  erg.update(120)
  await flush()
  assert.equal(trainer.getSnapshot().target, 120)
  await erg.stop()
  erg.update(125)
  assert.equal(trainer.getSnapshot().target, undefined)
  erg.start(140)
  await flush()
  await erg.stop()
  assert.deepEqual(commands, [[0], [7], [5, 100, 0], [5, 120, 0], [8, 1], [7], [5, 140, 0], [8, 1]])
  assert.deepEqual(warnings, [])
})

test('Während einer laufenden Anfrage zählt nur das letzte Ziel, Stopp verwirft weitere Ziele', async () => {
  const { erg, commands, ble, ack } = await setup()
  ble.reply = op => { if (op !== opcode.power) ack(op) }
  erg.start(100)
  await flush()
  erg.update(110)
  erg.update(120)
  assert.deepEqual(commands, [[0], [7], [5, 100, 0]])
  ack(opcode.power)
  await flush()
  erg.update(150)
  const stopping = erg.stop()
  ack(opcode.power)
  await stopping
  assert.deepEqual(commands.slice(3), [[5, 120, 0], [8, 1]])
})

test('Pause während Start/Resume sendet keinen verspäteten Wattwert', async () => {
  const { erg, commands, ble, ack } = await setup()
  ble.reply = op => { if (op !== opcode.start) ack(op) }
  erg.start(140)
  await flush()
  const stopping = erg.stop()
  ack(opcode.start)
  await stopping
  assert.deepEqual(commands, [[0], [7], [8, 1]])
})

test('Bei abgelehnter Leistung stoppt ERG ohne weitere Versuche', async () => {
  const { erg, commands, warnings, ble, ack } = await setup()
  ble.reply = op => ack(op, op === opcode.power ? result.failed : result.success)
  erg.start(100)
  await flush()
  erg.update(140)
  assert.deepEqual(commands, [[0], [7], [5, 100, 0], [8, 1]])
  assert.match(warnings[0], /fehlgeschlagen/)
})

test('Verbindungsabbruch und Freigabeentzug verhindern automatischen Wiederanlauf', async () => {
  for (const lost of [true, false]) {
    const { erg, commands, disconnect, connect, notifications, warnings } = await setup()
    erg.start(100)
    await flush()
    if (lost) {
      disconnect()
      await connect()
    } else notifications.get(FTMS.status)(command(0xff))
    erg.update(110)
    await flush()
    erg.update(130)
    assert.deepEqual(commands, [[0], [7], [5, 100, 0]])
    assert.match(warnings.at(-1), /nicht bestätigt/)
  }
})

test('Ein neues Ziel während Start/Resume ersetzt das ursprüngliche vor der Leistungsanforderung', async () => {
  const { erg, commands, ble, ack } = await setup()
  ble.reply = op => { if (op !== opcode.start) ack(op) }
  erg.start(200)
  await flush()
  erg.update(80)
  ack(opcode.start)
  await flush()
  await erg.stop()
  assert.deepEqual(commands, [[0], [7], [5, 80, 0], [8, 1]])
})

test('Unbestätigter Stopp warnt und sperrt die Steuerung bis zur Neuverbindung', async () => {
  const { trainer, erg, warnings, commands, ble, ack } = await setup()
  ble.reply = op => ack(op, op === opcode.stop ? result.failed : result.success)
  erg.start(100)
  await flush()
  await erg.stop()
  assert.match(warnings.at(-1), /Stopp nicht bestätigt/)
  assert.equal(trainer.getSnapshot().control, 'reconnect')
  erg.start(125)
  await flush()
  assert.deepEqual(commands, [[0], [7], [5, 100, 0], [8, 1]])
})
