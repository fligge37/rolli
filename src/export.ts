import { Capacitor, registerPlugin } from '@capacitor/core'
import type { RecordedSample, Recording } from './recording'

type NativeFit = { data: string; name: string }
type FitTiming = Pick<Recording, 'startedAt' | 'periods'>
type StravaResult = { status: 'connected' | 'cancelled' | 'removed' | 'uploaded' | 'pending' }

const native = registerPlugin<{
  shareFit(options: NativeFit): Promise<{ completed: boolean }>
  keepAwake(options: { active: boolean }): Promise<void>
}>('Workout')

export const hasStrava = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('RolliStrava')
const strava = registerPlugin<{
  manage(): Promise<StravaResult>
  upload(options: NativeFit): Promise<StravaResult>
}>('RolliStrava')

export function keepAwake(active: boolean) {
  if (Capacitor.getPlatform() === 'ios') void native.keepAwake({ active }).catch(console.error)
}

async function fitFile(recording: FitTiming, samples: RecordedSample[], demo: boolean) {
  const { startedAt, periods } = recording
  if (startedAt === undefined) throw new Error('Keine Aufzeichnung vorhanden.')
  const { encodeFit } = await import('./fit.ts')
  const bytes = encodeFit(startedAt, periods, samples, demo)
  const date = new Date(startedAt).toISOString().slice(0, 19).replaceAll(':', '-')
  const name = `Rolli${demo ? '-Demo' : ''}-${date}Z.fit`
  return { bytes, name }
}

function nativeFile({ name, bytes }: Awaited<ReturnType<typeof fitFile>>): NativeFit {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return { data: btoa(binary), name }
}

export async function exportStrava(recording: Recording, samples: RecordedSample[], demo: boolean) {
  if (!hasStrava) throw new Error('Strava ist in der iOS-App verfügbar.')
  if (demo) return strava.manage()
  return strava.upload(nativeFile(await fitFile(recording, samples, false)))
}

export async function exportFit(recording: FitTiming, samples: RecordedSample[], demo: boolean) {
  const { name, bytes } = await fitFile(recording, samples, demo)
  if (Capacitor.getPlatform() === 'ios') {
    const result = await native.shareFit(nativeFile({ name, bytes }))
    return result.completed ? 'geteilt' : 'abgebrochen'
  }

  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }))
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
  return 'angefordert'
}
