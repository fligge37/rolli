// Flat road, still air and a road bike. Speed in m/s, distance in metres.
const bikeKg = 8
const rollingCoefficient = 0.004
const airDensity = 1.225
const dragArea = 0.32
const drivetrainEfficiency = 0.97

export type RideMetrics = {
  speed?: number
  distance: number
  joules: number
}

// Each raw reading represents one recorded second, even after skipping an interval.
export function advanceRide(previous: RideMetrics | undefined, watts: number | undefined, weightKg: number, continuous: boolean): RideMetrics | undefined {
  if (watts === undefined) return previous && { ...previous, speed: undefined }

  const power = Math.max(0, watts)
  const mass = weightKg + bikeKg
  const initial = continuous ? previous?.speed ?? 0 : 0
  const rolling = mass * 9.81 * rollingCoefficient
  const drag = 0.5 * airDensity * dragArea * initial ** 2
  // Integrate kinetic energy so starting from rest needs no division by speed.
  const netWork = power * drivetrainEfficiency - (rolling + drag) * initial
  const speed = Math.sqrt(Math.max(0, initial ** 2 + 2 * netWork / mass))
  return {
    speed,
    distance: (previous?.distance ?? 0) + (initial + speed) / 2,
    joules: (previous?.joules ?? 0) + power,
  }
}

// About 1 kcal of metabolic energy per kJ of mechanical work.
export function calories(metrics: RideMetrics) {
  return Math.round(metrics.joules / 1000)
}

export function parseWeight(input: string) {
  const kg = Number(input.replace(',', '.'))
  if (/^\d{1,3}([.,]\d)?$/.test(input) && kg >= 20 && kg <= 300) return kg
}
