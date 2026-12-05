import { Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three'

export type ProjectileOwner = 'player' | 'enemy'

export class Projectile {
  readonly mesh: Mesh<SphereGeometry, MeshBasicMaterial>
  readonly owner: ProjectileOwner
  readonly damage: number
  readonly previousPosition = new Vector3()
  private readonly forwardAxis = new Vector3(0, 0, 1)
  private readonly unitDirection = new Vector3()
  private readonly velocity: Vector3
  private readonly segment = new Vector3()
  private readonly toCenter = new Vector3()
  private readonly closestPoint = new Vector3()
  private remainingLife: number

  constructor(
    geometry: SphereGeometry,
    material: MeshBasicMaterial,
    owner: ProjectileOwner,
    position: Vector3,
    direction: Vector3,
    speed: number,
    damage: number,
    lifetime: number,
  ) {
    this.owner = owner
    this.damage = damage
    this.remainingLife = lifetime
    this.unitDirection.copy(direction).normalize()
    this.velocity = direction.clone().multiplyScalar(speed)
    this.mesh = new Mesh(geometry, material)
    this.mesh.position.copy(position)
    this.mesh.scale.set(
      owner === 'enemy' ? 0.9 : 0.7,
      owner === 'enemy' ? 0.9 : 0.7,
      owner === 'enemy' ? 5 : 2.8,
    )
    this.mesh.quaternion.setFromUnitVectors(this.forwardAxis, this.unitDirection)
    this.previousPosition.copy(position)
    this.mesh.name = `${owner}-projectile`
  }

  update(deltaTime: number): void {
    this.previousPosition.copy(this.mesh.position)
    this.mesh.position.addScaledVector(this.velocity, deltaTime)
    this.remainingLife -= deltaTime
  }

  intersectsSphere(center: Vector3, radius: number): boolean {
    this.segment.subVectors(this.mesh.position, this.previousPosition)
    const lengthSquared = this.segment.lengthSq()
    const amount = lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, this.toCenter.subVectors(center, this.previousPosition).dot(this.segment) / lengthSquared))
    this.closestPoint.copy(this.previousPosition).addScaledVector(this.segment, amount)
    return this.closestPoint.distanceToSquared(center) <= radius * radius
  }

  get expired(): boolean { return this.remainingLife <= 0 }

  dispose(): void { this.mesh.removeFromParent() }
}