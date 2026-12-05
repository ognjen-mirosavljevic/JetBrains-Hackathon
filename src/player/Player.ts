import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { BranchingFlightPath, createFlightPathFrame, type FlightPath } from '../world/FlightPath.ts'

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
  private crashElapsed = 0
  private crashing = false

  constructor() {
    this.object.name = 'player-aircraft'
    this.createAircraft()
  }

  update(path: FlightPath, progress: number, movement: Vector2, deltaTime: number, speedMultiplier = 1): void {
    const movementSpeed = GAME_CONFIG.player.movementSpeed * speedMultiplier
    const velocityAlpha = 1 - Math.exp(-GAME_CONFIG.player.movementResponsiveness * speedMultiplier * deltaTime)
    this.velocity.x += (movement.x * movementSpeed - this.velocity.x) * velocityAlpha
    this.velocity.y += (movement.y * movementSpeed - this.velocity.y) * velocityAlpha
    const canyon = path instanceof BranchingFlightPath ? path : null
    const lateral = this.offset.x + this.velocity.x * deltaTime
    const limit = GAME_CONFIG.flight.horizontalMovementLimit
    this.offset.x = canyon ? canyon.steer(progress, lateral) : MathUtils.clamp(lateral, -limit, limit)
    this.offset.y = MathUtils.clamp(
      this.offset.y + this.velocity.y * deltaTime,
      GAME_CONFIG.flight.minimumVerticalMovementOffset,
      GAME_CONFIG.flight.maximumVerticalMovementOffset,
    )

    path.sample(progress, this.pathFrame)
    this.object.position
      .copy(this.pathFrame.position)
      .addScaledVector(this.pathFrame.up, GAME_CONFIG.flight.playerBaseHeight + this.offset.y)
    if (canyon) this.object.position.x += this.offset.x
    else this.object.position.addScaledVector(this.pathFrame.right, this.offset.x)

    this.backward.copy(this.pathFrame.tangent).negate()
    this.orientationMatrix.makeBasis(this.pathFrame.right, this.pathFrame.up, this.backward)
    this.baseOrientation.setFromRotationMatrix(this.orientationMatrix)
    this.tiltEuler.set(
      movement.y * GAME_CONFIG.player.maxPitchRadians,
      0,
      -movement.x * GAME_CONFIG.player.maxBankRadians - this.pathFrame.tangent.x * 0.28,
    )
    this.tiltOrientation.setFromEuler(this.tiltEuler)
    this.targetOrientation.copy(this.baseOrientation).multiply(this.tiltOrientation)
    const rotationAlpha = 1 - Math.exp(-GAME_CONFIG.player.rotationResponsiveness * speedMultiplier * deltaTime)
    this.object.quaternion.slerp(this.targetOrientation, rotationAlpha)
    this.forwardDirection.copy(this.pathFrame.tangent)
  }

  reset(): void {
    this.crashElapsed = 0
    this.crashing = false
    this.offset.set(0, 0)
    this.velocity.set(0, 0)
    this.object.position.set(0, GAME_CONFIG.flight.playerBaseHeight, 0)
    this.object.quaternion.identity()
    this.forwardDirection.set(0, 0, -1)
  }

  startCrash(): void {
    this.crashing = true
    this.crashElapsed = 0
  }

  updateCrash(deltaTime: number): void {
    if (!this.crashing) return
    this.crashElapsed += deltaTime
    this.object.position.y -= (2 + Math.min(this.crashElapsed, 4) * 2) * deltaTime
    this.object.rotateZ(1.25 * deltaTime)
    this.object.rotateX(0.65 * deltaTime)
  }

  dispose(): void {
    this.object.removeFromParent()
    this.geometries.forEach((geometry) => geometry.dispose())
    this.materials.forEach((material) => material.dispose())
  }

  private createAircraft(): void {
    const fuselageMaterial = this.material(0xfff1df, 0.32, 0.26)
    const darkMaterial = this.material(0x142b37, 0.32, 0.34)
    const accentMaterial = this.material(0xf78b32, 0.34, 0.28)
    const glowMaterial = this.material(0x77e8ff, 0.15, 0.45, 0x24c8ff)

    const fuselageProfile = [[0, -2.24], [0.25, -2.24], [0.42, -1.63], [0.61, -0.54], [0.57, 0.54], [0.43, 1.43], [0.21, 2.02], [0, 2.42]]
    const fuselageGeometry = this.geometry(new LatheGeometry(fuselageProfile.map(([radius, length]) => new Vector2(radius, length)), 12))
    fuselageGeometry.rotateX(-Math.PI / 2)
    const fuselage = new Mesh(fuselageGeometry, fuselageMaterial)

    const cockpitGeometry = this.geometry(new SphereGeometry(0.52, 12, 8))
    const cockpit = new Mesh(cockpitGeometry, darkMaterial)
    cockpit.scale.set(0.86, 0.68, 1.85)
    cockpit.position.set(0, 0.48, -0.8)

    const wing = new Shape([
      new Vector2(-0.52, 0.92), new Vector2(0.52, 0.92), new Vector2(2.98, -0.53),
      new Vector2(2.91, -0.97), new Vector2(0.68, -0.78), new Vector2(-0.68, -0.78),
      new Vector2(-2.91, -0.97), new Vector2(-2.98, -0.53),
    ])
    const wingGeometry = this.geometry(new ExtrudeGeometry(wing, { depth: 0.12, bevelEnabled: false }))
    wingGeometry.rotateX(-Math.PI / 2)
    const wings = new Mesh(wingGeometry, fuselageMaterial)
    wings.position.y = -0.07

    const wingtipGeometry = this.geometry(new BoxGeometry(0.33, 0.13, 0.31))
    const leftWingtip = new Mesh(wingtipGeometry, accentMaterial)
    const rightWingtip = leftWingtip.clone()
    leftWingtip.position.set(-2.77, 0, 0.73)
    rightWingtip.position.set(2.77, 0, 0.73)

    const fin = new Shape([new Vector2(0, 0), new Vector2(1.24, 0), new Vector2(1.05, 1.08), new Vector2(0.74, 1.08)])
    const tailGeometry = this.geometry(new ExtrudeGeometry(fin, { depth: 0.12, bevelEnabled: false }))
    tailGeometry.rotateY(-Math.PI / 2)
    const tail = new Mesh(tailGeometry, accentMaterial)
    tail.position.set(0.06, 0.29, 0.85)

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

    this.object.add(fuselage, cockpit, wings, leftWingtip, rightWingtip, tail, leftEngine, rightEngine, leftExhaust, rightExhaust)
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
