export type RouteBonusId = 'code-completion' | 'quick-fix' | 'refactor'
export type RoutePosition = 'left' | 'middle' | 'right'

export type RouteBonusAssignment = Record<RoutePosition, RouteBonusId>

export interface RouteSelection {
  readonly routeId: string
  readonly position: RoutePosition
  readonly bonusId: RouteBonusId
}

export interface RouteBonusState {
  routeBonus: RouteBonusId | null
}

export function setActiveRouteBonus(state: RouteBonusState, bonusId: RouteBonusId | null): void {
  state.routeBonus = bonusId
}

export function shuffleRouteBonuses(random: () => number = Math.random): RouteBonusAssignment {
  const bonuses: RouteBonusId[] = ['code-completion', 'quick-fix', 'refactor']
  for (let index = bonuses.length - 1; index > 0; index -= 1) {
    const randomValue = Math.max(0, Math.min(random(), 0.999999999))
    const swapIndex = Math.floor(randomValue * (index + 1))
    ;[bonuses[index], bonuses[swapIndex]] = [bonuses[swapIndex]!, bonuses[index]!]
  }

  return { left: bonuses[0]!, middle: bonuses[1]!, right: bonuses[2]! }
}