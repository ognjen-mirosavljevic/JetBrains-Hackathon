import { Group, Mesh, MeshStandardMaterial, type BufferGeometry, Vector3 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { createFlightPathFrame, type FlightPath } from '../world/FlightPath.ts'

export class Enemy {
  readonly object = new Group()
  readonly id: string
  readonly distance: number
  health: number
  attackCooldown = 0
  private readonly material: MeshStandardMaterial
  private readonly frame = createFlightPathFrame()
  private readonly phase: number
  private readonly horizontalOffset: number
  private readonly verticalOffset: number
  private hitFlash = 0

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
    this.health = health
    this.horizontalOffset = horizontalOffset
    this.verticalOffset = verticalOffset
    this.material = material.clone()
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

  update(path: FlightPath, elapsedTime: number, deltaTime: number, playerPosition: Vector3): void {
    path.sample(this.distance, this.frame)
    const weave = Math.sin(elapsedTime * 1.9 + this.phase)
    this.object.position.copy(this.frame.position)
      .addScaledVector(this.frame.right, this.horizontalOffset + weave * 1.8)
      .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + this.verticalOffset + weave * 0.55)
    this.object.lookAt(playerPosition)
    this.attackCooldown = Math.max(0, this.attackCooldown - deltaTime)
    this.hitFlash = Math.max(0, this.hitFlash - deltaTime)
    this.material.emissive.setHex(this.hitFlash > 0 ? 0xffc7a6 : 0x4c100e)
    this.material.emissiveIntensity = this.hitFlash > 0 ? 2.4 : 0.75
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