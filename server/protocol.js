export const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
export const isSequence = (value) => Number.isSafeInteger(value) && value >= 0

export function readInput(value) {
  if (!isRecord(value) || !isSequence(value.sequence)
      || !Number.isFinite(value.x) || !Number.isFinite(value.y) || typeof value.fire !== 'boolean') return null
  return {
    sequence: value.sequence,
    x: Math.max(-1, Math.min(1, value.x)),
    y: Math.max(-1, Math.min(1, value.y)),
    fire: value.fire,
  }
}

export function readResult(value) {
  if (!Number.isSafeInteger(value.score) || value.score < 0
      || !Number.isFinite(value.elapsedTime) || value.elapsedTime < 0 || value.elapsedTime > 86_400) return null
  return { score: value.score, elapsedTime: value.elapsedTime }
}
