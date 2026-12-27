import { Capacitor, registerPlugin } from '@capacitor/core'
import type { RecordedSample, Recording } from './recording'

const native = registerPlugin<{
  shareFit(options: { data: string; name: string }): Promise<{ completed: boolean }>
  keepAwake(options: { active: boolean }): Promise<void>
}>('Workout')

export function keepAwake(active: boolean) {
  if (Capacitor.getPlatform() === 'ios') void native.keepAwake({ active }).catch(console.error)
}

export async function exportFit(recording: Recording, samples: RecordedSample[], demo: boolean) {
  const { startedAt, periods } = recording
  if (startedAt === undefined) throw new Error('Keine Aufzeichnung vorhanden.')
  const { encodeFit } = await import('./fit')
  const bytes = encodeFit(startedAt, periods, samples, demo)
  const date = new Date(startedAt).toISOString().slice(0, 19).replaceAll(':', '-')
  const name = `Rolli${demo ? '-Demo' : ''}-${date}Z.fit`
  if (Capacitor.getPlatform() === 'ios') {
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    const result = await native.shareFit({ data: btoa(binary), name })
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
