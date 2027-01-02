import { Encoder, Profile, Utils } from '@garmin/fitsdk'
import type { Mesg, FileIdMesg, DeviceInfoMesg, EventMesg, RecordMesg, LapMesg, SessionMesg, ActivityMesg } from '@garmin/fitsdk'
import { average } from './ride.ts'
import { calories } from './rideMetrics.ts'
import { activeSeconds, type RecordedSample, type Period } from './recording.ts'

function uint8(value?: number) {
  if (value !== undefined && value >= 0 && Math.round(value) < 255) return Math.round(value)
}

export function encodeFit(startedAt: number, periods: Period[], samples: RecordedSample[], demo: boolean) {
  if (!periods.length || !samples.length) throw new Error('Keine Aufzeichnung vorhanden.')
  const encoder = new Encoder()
  const msg = Profile.MesgNum
  const write = <T extends Mesg>(num: number, data: T) => encoder.onMesg(num, data)
  const startTime = Math.floor((startedAt - Utils.FIT_EPOCH_MS) / 1000)
  const totalElapsedTime = periods.at(-1)!.end
  const totalTimerTime = activeSeconds(periods)
  const timestamp = startTime + totalElapsedTime
  const product = { manufacturer: 'development', product: 1, productName: demo ? 'Rolli Demo' : 'Rolli' } as const
  write<FileIdMesg>(msg.FILE_ID, { ...product, type: 'activity', timeCreated: startTime, serialNumber: 1 })
  write<DeviceInfoMesg>(msg.DEVICE_INFO, { ...product, timestamp: startTime, deviceIndex: 0, serialNumber: 1 })

  const timer = (second: number, eventType: 'start' | 'stopAll') =>
    write<EventMesg>(msg.EVENT, { event: 'timer', eventType, timestamp: startTime + second })
  // FIT power is unsigned. Leave unsupported values missing, preserving real zeros.
  const readings = samples.map(sample => ({
    ...sample,
    watts: sample.watts !== undefined && sample.watts >= 0 ? sample.watts : undefined,
    bpm: uint8(sample.bpm),
    cadence: sample.cadence !== undefined && sample.cadence >= 0 && sample.cadence < 255 ? sample.cadence : undefined,
  }))
  let index = 0
  for (const { start, end } of periods) {
    timer(start, 'start')
    while (index < readings.length && readings[index].second < end) {
      const sample = readings[index++]
      const { metrics, cadence } = sample
      write<RecordMesg>(msg.RECORD, {
        timestamp: startTime + sample.second,
        power: sample.watts, heartRate: sample.bpm,
        // FTMS measures half revolutions per minute. FIT splits these across two fields.
        cadence: cadence === undefined ? undefined : Math.floor(cadence),
        fractionalCadence: cadence === undefined ? undefined : cadence % 1,
        speed: metrics?.speed, distance: metrics?.distance,
        calories: metrics && calories(metrics),
      })
    }
    timer(end, 'stopAll')
  }

  const totals = readings.at(-1)?.metrics
  const summary = {
    startTime, timestamp, totalTimerTime, totalElapsedTime, messageIndex: 0,
    sport: 'cycling', subSport: 'indoorCycling', eventType: 'stop',
    avgPower: average(readings, 'watts'), avgHeartRate: uint8(average(readings, 'bpm')),
    avgCadence: uint8(average(readings, 'cadence')),
    totalDistance: totals?.distance, totalCalories: totals && calories(totals),
    avgSpeed: totals && totals.distance / totalTimerTime,
  } as const
  write<LapMesg>(msg.LAP, { ...summary, event: 'lap', lapTrigger: 'sessionEnd' })
  write<SessionMesg>(msg.SESSION, {
    ...summary, event: 'session', firstLapIndex: 0, numLaps: 1, trigger: 'activityEnd',
  })
  const offset = new Date(startedAt + totalElapsedTime * 1000).getTimezoneOffset()
  write<ActivityMesg>(msg.ACTIVITY, {
    timestamp, localTimestamp: timestamp - offset * 60, totalTimerTime, numSessions: 1,
    type: 'manual', event: 'activity', eventType: 'stop',
  })
  return encoder.close()
}
