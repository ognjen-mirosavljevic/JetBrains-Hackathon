import { Vector3 } from 'three'

export interface FlightPathFrame {
  readonly position: Vector3
  readonly tangent: Vector3
  readonly right: Vector3
  readonly up: Vector3
}

export interface FlightPath {
  readonly id: string
  sample(distance: number, target: FlightPathFrame): FlightPathFrame
}

export class TransitionFlightPath implements FlightPath {
  readonly id: string
  private readonly fromFrame = createFlightPathFrame()
  private readonly toFrame = createFlightPathFrame()
  private readonly blendedUp = new Vector3()
  private readonly from: FlightPath
  private readonly to: FlightPath
  private readonly startDistance: number
  private readonly transitionDistance: number

  constructor(
    from: FlightPath,
    to: FlightPath,
    startDistance: number,
    transitionDistance: number,
  ) {
    this.from = from
    this.to = to
    this.startDistance = startDistance
    this.transitionDistance = Math.max(transitionDistance, 1)
    this.id = to.id
  }

  sample(distance: number, target: FlightPathFrame): FlightPathFrame {
    this.from.sample(distance, this.fromFrame)
    this.to.sample(distance, this.toFrame)

    const linearAlpha = Math.max(0, Math.min(1, (distance - this.startDistance) / this.transitionDistance))
    const alpha = linearAlpha * linearAlpha * (3 - 2 * linearAlpha)
    target.position.copy(this.fromFrame.position).lerp(this.toFrame.position, alpha)
    target.tangent.copy(this.fromFrame.tangent).lerp(this.toFrame.tangent, alpha).normalize()
    target.right.copy(this.fromFrame.right).lerp(this.toFrame.right, alpha)
      .addScaledVector(target.tangent, -target.right.dot(target.tangent))
      .normalize()
    this.blendedUp.copy(this.fromFrame.up).lerp(this.toFrame.up, alpha)
    target.up.crossVectors(target.right, target.tangent).normalize()

    if (target.up.dot(this.blendedUp) < 0) {
      target.right.negate()
      target.up.negate()
    }

    return target
  }
}

export function createFlightPathFrame(): FlightPathFrame {
  return {
    position: new Vector3(),
    tangent: new Vector3(0, 0, -1),
    right: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
  }
}

export class StraightFlightPath implements FlightPath {
  readonly id = 'foundation-straight'

  sample(distance: number, target: FlightPathFrame): FlightPathFrame {
    target.position.set(0, 0, -distance)
    target.tangent.set(0, 0, -1)
    target.right.set(1, 0, 0)
    target.up.set(0, 1, 0)
    return target
  }
}
