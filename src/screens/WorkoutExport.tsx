import { useState } from 'react'
import { exportFit } from '../export'
import type { Recording, RecordedSample } from '../recording'

type Props = {
  recording: Recording
  samples: RecordedSample[]
  demo: boolean
  warning: string
  stopping: boolean
  onExit: () => void
  onBack?: () => void
}

export function WorkoutExport({ recording, samples, demo, warning, stopping, onExit, onBack }: Props) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [exported, setExported] = useState(false)

  async function share() {
    setBusy(true)
    try {
      const result = await exportFit(recording, samples, demo)
      if (result === 'abgebrochen') {
        setMessage('Teilen abgebrochen. Du kannst es erneut versuchen.')
      } else {
        setExported(true)
        setMessage(result === 'geteilt' ? 'FIT-Datei geteilt.' : 'Download angefordert. Bitte prüfe deine Downloads.')
      }
    } catch {
      setMessage('Export fehlgeschlagen. Die Messwerte sind noch da. Bitte versuche es erneut.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="page panel gap-4 tablet:gap-8">
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{onBack ? 'Workout beenden?' : 'Workout abgeschlossen'}</h1>
        {stopping && <p role="status">Rolle wird gestoppt …</p>}
        {warning && <p role="alert" className="text-red-400">{warning}</p>}
        {demo && <p>Demo mit simulierten Messwerten</p>}
        <p>Rolli merkt sich nur den Trainingsplan. Exportiere die Messwerte, bevor du zur Übersicht zurückkehrst.</p>
      </div>
      <div className="space-y-4">
        <button className="action min-h-11 w-full" disabled={busy || stopping} onClick={share}>
          {demo ? 'Demo als FIT exportieren' : 'FIT exportieren'}
        </button>
        {message && <p role="status">{message}</p>}
        <p className="text-sm text-muted">
          Strava und Garmin Connect nehmen die Datei im Web an. Auf dem iPhone kannst du sie mit RunGap
          an Suunto, Strava und Garmin Connect senden. Dafür brauchst du das kostenpflichtige „Swag Bag“.
        </p>
        <button className="choice w-full" disabled={busy || stopping} onClick={onExit}>
          {exported ? 'Zur Übersicht' : 'Ohne Export zur Übersicht'}
        </button>
        {onBack && <button className="min-h-11 w-full text-purple-300" disabled={busy || stopping} onClick={onBack}>
          Zurück zum pausierten Workout
        </button>}
      </div>
    </section>
  )
}
