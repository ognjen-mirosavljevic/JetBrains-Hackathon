import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector2,
  Vector3,
} from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { createFlightPathFrame, type FlightPath } from '../world/FlightPath.ts'

export class Player {
  readonly object = new Group()
  readonly worldPosition = this.object.position
  readonly forwardDirection = new Vector3(0, 0, -1)
  private readonly offset = new Vector2()
  private readonly velocity = new Vector2()
  private readonly pathFrame = createFlightPathFrame()
  private readonly orientationMatrix = new Matrix4()
  private readonly baseOrientation = new Quaternion()
  private readonly tiltOrientation = new Quaternion()
  private readonly targetOrientation = new Quaternion()
  private readonly tiltEuler = new Euler()
  private readonly backward = new Vector3()
  private readonly geometries: BufferGeometry[] = []
  private readonly materials: MeshStandardMaterial[] = []

  constructor() {
    this.object.name = 'player-aircraft'
    this.createAircraft()
  }

  update(path: FlightPath, progress: number, movement: Vector2, deltaTime: number): void {
    const velocityAlpha = 1 - Math.exp(-GAME_CONFIG.player.movementResponsiveness * deltaTime)
    this.velocity.x += (movement.x * GAME_CONFIG.player.movementSpeed - this.velocity.x) * velocityAlpha
    this.velocity.y += (movement.y * GAME_CONFIG.player.movementSpeed - this.velocity.y) * velocityAlpha
    this.offset.x = Math.max(-GAME_CONFIG.flight.horizontalMovementLimit, Math.min(GAME_CONFIG.flight.horizontalMovementLimit, this.offset.x + this.velocity.x * deltaTime))
    this.offset.y = Math.max(
      GAME_CONFIG.flight.minimumVerticalMovementOffset,
      Math.min(GAME_CONFIG.flight.maximumVerticalMovementOffset, this.offset.y + this.velocity.y * deltaTime),
    )

    path.sample(progress, this.pathFrame)
    this.object.position
      .copy(this.pathFrame.position)
      .addScaledVector(this.pathFrame.right, this.offset.x)
      .addScaledVector(this.pathFrame.up, GAME_CONFIG.flight.playerBaseHeight + this.offset.y)

    this.backward.copy(this.pathFrame.tangent).negate()
    this.orientationMatrix.makeBasis(this.pathFrame.right, this.pathFrame.up, this.backward)
    this.baseOrientation.setFromRotationMatrix(this.orientationMatrix)
    this.tiltEuler.set(
      movement.y * GAME_CONFIG.player.maxPitchRadians,
      0,
      -movement.x * GAME_CONFIG.player.maxBankRadians,
    )
    this.tiltOrientation.setFromEuler(this.tiltEuler)
    this.targetOrientation.copy(this.baseOrientation).multiply(this.tiltOrientation)
    const rotationAlpha = 1 - Math.exp(-GAME_CONFIG.player.rotationResponsiveness * deltaTime)
    this.object.quaternion.slerp(this.targetOrientation, rotationAlpha)
    this.forwardDirection.copy(this.pathFrame.tangent)
  }

  reset(): void {
    this.offset.set(0, 0)
    this.velocity.set(0, 0)
    this.object.position.set(0, GAME_CONFIG.flight.playerBaseHeight, 0)
    this.object.quaternion.identity()
  }

  dispose(): void {
    this.object.removeFromParent()
    this.geometries.forEach((geometry) => geometry.dispose())
    this.materials.forEach((material) => material.dispose())
  }

  private createAircraft(): void {
    const fuselageMaterial = this.material(0xe8f5ff, 0.35, 0.55)
    const darkMaterial = this.material(0x10223b, 0.7, 0.32)
    const accentMaterial = this.material(0xff3dbf, 0.25, 0.5, 0xff149c)
    const glowMaterial = this.material(0x77e8ff, 0.15, 0.45, 0x24c8ff)

    const fuselageGeometry = this.geometry(new ConeGeometry(0.78, 4.8, 8))
    fuselageGeometry.rotateX(-Math.PI / 2)
    const fuselage = new Mesh(fuselageGeometry, fuselageMaterial)
    fuselage.position.z = -0.25

    const cockpitGeometry = this.geometry(new ConeGeometry(0.48, 1.55, 8))
    cockpitGeometry.rotateX(-Math.PI / 2)
    const cockpit = new Mesh(cockpitGeometry, darkMaterial)
    cockpit.scale.set(1, 0.58, 1)
    cockpit.position.set(0, 0.48, -0.72)

    const wingGeometry = this.geometry(new BoxGeometry(5.8, 0.12, 1.45))
    const wings = new Mesh(wingGeometry, fuselageMaterial)
    wings.position.z = 0.2
    wings.rotation.y = 0.06

    const tailGeometry = this.geometry(new BoxGeometry(0.12, 1.35, 1.05))
    const tail = new Mesh(tailGeometry, accentMaterial)
    tail.position.set(0, 0.58, 1.35)
    tail.rotation.x = -0.16

    const engineGeometry = this.geometry(new CylinderGeometry(0.22, 0.32, 1.15, 12))
    engineGeometry.rotateX(Math.PI / 2)
    const leftEngine = new Mesh(engineGeometry, darkMaterial)
    const rightEngine = leftEngine.clone()
    leftEngine.position.set(-1.45, -0.05, 0.45)
    rightEngine.position.set(1.45, -0.05, 0.45)

    const exhaustGeometry = this.geometry(new CylinderGeometry(0.11, 0.24, 0.7, 10))
    exhaustGeometry.rotateX(Math.PI / 2)
    const leftExhaust = new Mesh(exhaustGeometry, glowMaterial)
    const rightExhaust = leftExhaust.clone()
    leftExhaust.position.set(-1.45, -0.05, 1.32)
    rightExhaust.position.set(1.45, -0.05, 1.32)

    this.object.add(fuselage, cockpit, wings, tail, leftEngine, rightEngine, leftExhaust, rightExhaust)
    this.object.scale.setScalar(0.72)
  }

  private geometry<T extends BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry)
    return geometry
  }

  private material(color: number, roughness: number, metalness: number, emissive = 0x000000): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity: emissive ? 1.5 : 0, side: DoubleSide })
    this.materials.push(material)
    return material
  }
}
