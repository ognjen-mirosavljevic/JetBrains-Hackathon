export const GAME_CONFIG = {
  simulation: { maxDeltaTime: 0.05 },
  flight: {
    forwardSpeed: 34,
    horizontalMovementLimit: 18,
    minimumVerticalMovementOffset: -4,
    maximumVerticalMovementOffset: 10,
    playerBaseHeight: 2.75,
  },
  player: { movementSpeed: 15, movementResponsiveness: 7.5, rotationResponsiveness: 9, maxBankRadians: Math.PI * 0.22, maxPitchRadians: Math.PI * 0.1 },
  camera: { fieldOfView: 65, nearPlane: 0.1, farPlane: 900, followDistance: 18, height: 11, lookAheadDistance: 31, lookHeight: 2.4, positionResponsiveness: 7 },
  environment: { riverHalfWidth: 22, ringSpacing: 46, ringRadius: 3.1, ringAheadCount: 8 },
  round: { durationSeconds: 120 },
} as const
