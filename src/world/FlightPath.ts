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
