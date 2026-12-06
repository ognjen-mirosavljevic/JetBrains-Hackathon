import { Group, Mesh, MeshStandardMaterial, type BufferGeometry, Vector3 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { createFlightPathFrame, type FlightPath } from '../world/FlightPath.ts'

export class Enemy {
  readonly object = new Group()
  readonly id: string
  readonly distance: number
  readonly maxHealth: number
  health: number
  attackCooldown = 0
  private readonly material: MeshStandardMaterial
  private readonly healthColor: number
  private readonly frame = createFlightPathFrame()
  private readonly phase: number
  private readonly horizontalOffset: number
  private readonly verticalOffset: number
  private hitFlash = 0
  private hasEnteredAttackRange = false

  constructor(
    id: string,
    bodyGeometry: BufferGeometry,
    wingGeometry: BufferGeometry,
    material: MeshStandardMaterial,
    distance: number,
    horizontalOffset: number,
    verticalOffset: number,
    health: number,
  ) {
    this.id = id
    this.distance = distance
    this.maxHealth = health
    this.health = health
    this.healthColor = GAME_CONFIG.combat.enemyHealthColors[health as keyof typeof GAME_CONFIG.combat.enemyHealthColors]
    this.horizontalOffset = horizontalOffset
    this.verticalOffset = verticalOffset
    this.material = material.clone()
    this.material.color.setHex(this.healthColor)
    this.material.emissive.setHex(this.healthColor)
    this.phase = Math.random() * Math.PI * 2
    this.object.name = `enemy-${id}`

    const body = new Mesh(bodyGeometry, this.material)
    const wings = new Mesh(wingGeometry, this.material)
    wings.position.z = -0.1
    const tail = new Mesh(wingGeometry, this.material)
    tail.scale.set(0.38, 0.75, 0.65)
    tail.position.set(0, 0, -0.85)
    this.object.add(body, wings, tail)
  }

  update(path: FlightPath, elapsedTime: number, deltaTime: number, playerPosition: Vector3, inAttackRange = false): void {
    path.sample(this.distance, this.frame)
    this.predictPosition(elapsedTime, this.object.position)
    this.object.lookAt(playerPosition)
    if (inAttackRange) {
      if (!this.hasEnteredAttackRange) {
        this.attackCooldown = GAME_CONFIG.combat.enemyFirstAttackDelay
        this.hasEnteredAttackRange = true
      } else {
        this.attackCooldown = Math.max(0, this.attackCooldown - deltaTime)
      }
    }
    this.hitFlash = Math.max(0, this.hitFlash - deltaTime)
    this.material.emissive.setHex(this.hitFlash > 0 ? 0xffc7a6 : this.healthColor)
    this.material.emissiveIntensity = this.hitFlash > 0 ? 2.4 : 0.45
  }

  predictPosition(elapsedTime: number, target: Vector3): Vector3 {
    const weave = Math.sin(elapsedTime * 1.9 + this.phase)
    return target.copy(this.frame.position)
      .addScaledVector(this.frame.right, this.horizontalOffset + weave * 1.8)
      .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + this.verticalOffset + weave * 0.55)
  }

  receiveHit(): boolean {
    this.health -= 1
    this.hitFlash = 0.18
    return this.health <= 0
  }

  beginAttack(cooldown: number): void {
    this.attackCooldown = cooldown
  }

  dispose(): void {
    this.object.removeFromParent()
    this.material.dispose()
  }
}
