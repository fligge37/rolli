import { useState } from 'react'
import { exportFit, exportStrava, hasStrava } from '../export'
import type { Recording, RecordedSample } from '../recording'

type Props = {
  recording: Recording
  samples: RecordedSample[]
  demo: boolean
  warning: string
  stopping: boolean
  onExit: () => Promise<void>
  onLeave: () => void
  onBack?: () => void
}

export function WorkoutExport({ recording, samples, demo, warning, stopping, onExit, onLeave, onBack }: Props) {
  const [busy, setBusy] = useState<'fit' | 'strava' | 'save' | null>(null)
  const [message, setMessage] = useState('')
  const [exported, setExported] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [strava, setStrava] = useState<'ready' | 'pending' | 'uploaded'>('ready')

  async function save() {
    setBusy('save')
    try {
      await onExit()
    } catch {
      setSaveFailed(true)
      setBusy(null)
    }
  }

  async function share() {
    setBusy('fit')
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
      setBusy(null)
    }
  }

  async function sendToStrava() {
    setBusy('strava')
    setMessage('')
    try {
      const { status } = await exportStrava(recording, samples, demo)
      if (status === 'uploaded' || status === 'pending') setStrava(status)
      if (status === 'uploaded') setExported(true)
      setMessage({
        connected: 'Strava verbunden. Demos werden nicht hochgeladen.',
        removed: 'Strava-Zugang von diesem Gerät entfernt.',
        cancelled: 'Abgebrochen. Keine Fahrt gesendet.',
        pending: 'Strava verarbeitet die Fahrt noch. Du kannst den Status erneut prüfen.',
        uploaded: 'Fahrt auf Strava gespeichert.',
      }[status])
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Strava ist gerade nicht erreichbar.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="page panel gap-4 tablet:gap-8">
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{onBack ? 'Workout beenden?' : 'Workout abgeschlossen'}</h1>
        {stopping && <p role="status">Rolle wird gestoppt …</p>}
        {warning && <p role="alert" className="text-red-400">{warning}</p>}
        {demo && <p>Demo mit simulierten Messwerten</p>}
        <p>Nach dem Speichern kannst du in der Übersicht deine Trainingswerte ansehen und die FIT-Datei erneut exportieren.</p>
      </div>
      <div className="space-y-4">
        <button className="action min-h-11 w-full" disabled={!!busy || stopping} onClick={share}>
          {demo ? 'Demo als FIT exportieren' : 'FIT exportieren'}
        </button>
        {hasStrava && (
          <button className="choice min-h-11 w-full" disabled={!!busy || stopping || strava === 'uploaded'}
            onClick={sendToStrava}>
            {busy === 'strava' ? 'Strava …' : demo ? 'Strava einrichten' :
              strava === 'uploaded' ? 'Auf Strava gespeichert' :
                strava === 'pending' ? 'Strava-Status prüfen' : 'Auf Strava hochladen'}
          </button>
        )}
        {message && <p role="status">{message}</p>}
        <p className="text-sm text-muted">
          Die FIT-Datei kannst du bei Garmin Connect, Suunto und Strava im Web hochladen.
        </p>
        {saveFailed && <p role="alert" className="text-red-400">
          Speichern fehlgeschlagen. Exportiere die FIT-Datei zur Sicherheit und versuche es erneut.
        </p>}
        <button className="choice w-full" disabled={!!busy || stopping} onClick={save}>
          {busy === 'save' ? 'Speichern …' : exported ? 'Zur Übersicht' : 'Speichern und zur Übersicht'}
        </button>
        {saveFailed && <button className="min-h-11 w-full text-purple-300" disabled={!!busy} onClick={() => {
          if (window.confirm('Ohne Speichern zur Übersicht? Ungesicherte Messwerte gehen verloren.')) onLeave()
        }}>Ohne Speichern schließen</button>}
        {onBack && <button className="min-h-11 w-full text-purple-300" disabled={!!busy || stopping} onClick={onBack}>
          Zurück zum pausierten Workout
        </button>}
      </div>
    </section>
  )
}
