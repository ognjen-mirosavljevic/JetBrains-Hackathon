export const GAME_CONFIG = {
  simulation: { maxDeltaTime: 0.05 },
  flight: { forwardSpeed: 34, corridorHalfWidth: 10, corridorHalfHeight: 5.5, playerBaseHeight: 2.25 },
  player: { movementSpeed: 15, movementResponsiveness: 7.5, rotationResponsiveness: 9, maxBankRadians: Math.PI * 0.22, maxPitchRadians: Math.PI * 0.1 },
  camera: { fieldOfView: 62, nearPlane: 0.1, farPlane: 900, followDistance: 13.5, height: 6.2, lookAheadDistance: 26, lookHeight: 1.8, positionResponsiveness: 8 },
  environment: { markerCount: 26, markerSpacing: 18, ringSpacing: 42, ringRadius: 5.25, ringAheadCount: 8 },
  round: { durationSeconds: 120 },
} as const
