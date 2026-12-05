import { MathUtils, Vector3 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { shuffleRouteBonuses, type RouteBonusAssignment, type RouteBonusId, type RoutePosition, type RouteSelection } from '../shared/RouteBonus.ts'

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

export type Branch = -1 | 0 | 1

export interface FlightFork {
  readonly start: number
  readonly end: number
  readonly separation: number
  readonly bonuses: RouteBonusAssignment
  branch: Branch | null
}

export function forkSpread(fork: Readonly<FlightFork>, distance: number): number {
  const opening = Math.min((distance - fork.start) / 112, (fork.end - distance) / 132)
  return fork.separation * MathUtils.smoothstep(opening, 0, 1)
}

export function dividerHalfWidth(spread: number): number {
  return 10.2 * MathUtils.smoothstep(spread, 19, 56)
}

export class BranchingFlightPath implements FlightPath {
  readonly id = 'canyon-branching-route'
  private readonly forks: FlightFork[] = []
  private readonly random: () => number
  private nextForkStart: number
  private pendingRouteSelection: RouteSelection | undefined

  constructor(random: () => number = Math.random) {
    this.random = random
    this.nextForkStart = 98 + random() * 38
  }

  reset(): void {
    this.forks.length = 0
    this.nextForkStart = 98 + this.random() * 38
    this.pendingRouteSelection = undefined
  }

  forkAt(distance: number): FlightFork | undefined {
    while (this.nextForkStart <= distance) {
      const start = this.nextForkStart
      const end = start + 315 + this.random() * 48
      this.forks.push({
        start,
        end,
        separation: 58 + this.random() * 6,
        bonuses: shuffleRouteBonuses(this.random),
        branch: null,
      })
      this.nextForkStart = end + 130 + this.random() * 165
    }

    const fork = this.forks.findLast((candidate) => candidate.start <= distance)
    return fork && distance < fork.end ? fork : undefined
  }

  isRouteSelectionPending(distance: number): boolean {
    return this.forkAt(distance)?.branch === null
  }

  getUpcomingFork(distance: number, lookAhead: number): Readonly<FlightFork> | undefined {
    this.forkAt(distance + lookAhead)
    return this.forks.find((candidate) => candidate.branch === null
      && candidate.end >= distance
      && candidate.start <= distance + lookAhead)
  }

  consumeRouteSelection(): RouteSelection | undefined {
    const selection = this.pendingRouteSelection
    this.pendingRouteSelection = undefined
    return selection
  }

  steer(distance: number, offset: number): number {
    const limit = GAME_CONFIG.flight.horizontalMovementLimit
    const fork = this.forkAt(distance)
    let lateral = MathUtils.clamp(offset, -limit, limit)
    if (!fork || distance < fork.start + 40) return lateral

    const spread = forkSpread(fork, distance)
    if (fork.branch === null) {
      const edge = spread / 2
      fork.branch = lateral < -edge ? -1 : lateral > edge ? 1 : 0
      const position: RoutePosition = fork.branch < 0 ? 'left' : fork.branch > 0 ? 'right' : 'middle'
      const bonusId: RouteBonusId = fork.bonuses[position]
      this.pendingRouteSelection = { routeId: `fork-${fork.start}`, position, bonusId }
      // Rebase the steering offset so the plane keeps its position when the route changes.
      lateral -= fork.branch * spread
    }

    const divider = dividerHalfWidth(spread)
    if (divider === 0) return lateral

    const innerLimit = Math.min(limit, spread / 2 - divider - Math.min(divider, 2.3))
    return MathUtils.clamp(lateral, fork.branch === -1 ? -limit : -innerLimit, fork.branch === 1 ? limit : innerLimit)
  }

  sample(distance: number, target: FlightPathFrame): FlightPathFrame {
    return this.writeFrame(distance, target, this.forkAt(distance))
  }

  sampleCenterline(distance: number, target: FlightPathFrame): FlightPathFrame {
    return this.writeFrame(distance, target)
  }

  private writeFrame(distance: number, target: FlightPathFrame, fork?: Readonly<FlightFork>): FlightPathFrame {
    const lateral = this.centerX(distance, fork)
    const slope = this.centerX(distance + 0.5, fork) - this.centerX(distance - 0.5, fork)
    target.position.set(lateral, 0, -distance)
    target.tangent.set(slope, 0, -1).normalize()
    target.right.set(1, 0, slope).normalize()
    target.up.set(0, 1, 0)
    return target
  }

  private centerX(distance: number, fork?: Readonly<FlightFork>): number {
    const bend = 27 * (1 - Math.cos(distance * 0.0115)) + 7 * Math.sin(distance * 0.023)
    return bend + (fork?.branch ? fork.branch * forkSpread(fork, distance) : 0)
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
