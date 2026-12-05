import { Group, Matrix4, Mesh, MeshStandardMaterial, Scene, TorusGeometry, Vector3 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { CanyonScenery } from './CanyonScenery.ts'
import { BranchingFlightPath, createFlightPathFrame, forkSpread, type FlightPath } from './FlightPath.ts'

const HORIZONTAL_OFFSETS = [0, -7, 4, 10, -3, -10, 2, 8]
const VERTICAL_OFFSETS = [0, 2.4, -2.5, 4.2, 1.2, -2.5, 4.4, 0.5]
const RING_CLEARANCE = GAME_CONFIG.environment.ringRadius

interface BonusRing {
  readonly mesh: Mesh<TorusGeometry, MeshStandardMaterial>
  distance: number
  passed: boolean
  passedAt: number
}

export class Environment {
  private path: FlightPath
  private readonly root = new Group()
  private readonly scenery: CanyonScenery
  private readonly frame = createFlightPathFrame()
  private readonly playerFrame = createFlightPathFrame()
  private readonly backward = new Vector3()
  private readonly ringMatrix = new Matrix4()
  private readonly previousPosition = new Vector3()
  private readonly crossing = new Vector3()
  private readonly ringGeometry = new TorusGeometry(GAME_CONFIG.environment.ringRadius, 0.19, 12, 52)
  private readonly ringMaterial = new MeshStandardMaterial({
    color: 0xfaa739, emissive: 0xff960f, emissiveIntensity: 1.2, roughness: 0.32, metalness: 0.26,
  })
  private readonly onCourseMaterial = new MeshStandardMaterial({
    color: 0x50f28a, emissive: 0x24e875, emissiveIntensity: 1.8, roughness: 0.32, metalness: 0.26,
  })
  private readonly passedMaterial = new MeshStandardMaterial({
    color: 0x96ffd9, emissive: 0x54f2a4, emissiveIntensity: 1.4,
  })
  private readonly rings: BonusRing[] = []
  private nextRingDistance: number = GAME_CONFIG.environment.ringSpacing
  private hasPreviousPosition = false

  constructor(scene: Scene, path: FlightPath) {
    this.path = path
    this.root.name = 'flight-environment'
    scene.add(this.root)
    this.scenery = new CanyonScenery(scene, this.root, path)
    for (let index = 0; index < GAME_CONFIG.environment.ringAheadCount; index += 1) {
      const mesh = new Mesh(this.ringGeometry, this.ringMaterial)
      mesh.visible = false
      this.rings.push({ mesh, distance: 0, passed: false, passedAt: 0 })
      this.root.add(mesh)
    }
  }

  setPath(path: FlightPath): void {
    this.path = path
    this.scenery.setPath(path)
    this.hasPreviousPosition = false
  }

  update(progress: number, playerPosition: Vector3, elapsedTime: number): {
    points: number
    onCourse: boolean
    collectedRings: { ringId: string; position: Vector3 }[]
  } {
    this.scenery.update(progress, playerPosition, elapsedTime)
    const canyon = this.path instanceof BranchingFlightPath ? this.path : null
    const { ringSpacing } = GAME_CONFIG.environment
    this.path.sample(progress, this.playerFrame)
    this.crossing.copy(playerPosition).sub(this.playerFrame.position)
    const playerHorizontal = this.crossing.dot(this.playerFrame.right)
    const playerVertical = this.crossing.dot(this.playerFrame.up) - GAME_CONFIG.flight.playerBaseHeight
    let points = 0
    const collectedRings: { ringId: string; position: Vector3 }[] = []

    for (const ring of this.rings) {
      if (ring.distance === 0 || progress - ring.distance > ringSpacing * 0.55) {
        do {
          ring.distance = this.nextRingDistance
          this.nextRingDistance += ringSpacing
          const fork = canyon?.forkAt(ring.distance)
          // Leave the entrances and exits of the three channels clear.
          if (!fork || forkSpread(fork, ring.distance) >= 48) break
        } while (true)
        ring.passed = false
        ring.passedAt = 0
        ring.mesh.material = this.ringMaterial
      }

      ring.mesh.visible = (!ring.passed || elapsedTime - ring.passedAt < 0.35)
        && canyon?.forkAt(ring.distance)?.branch !== null
      if (!ring.mesh.visible) continue

      this.placeRing(ring)
      if (!ring.passed && this.hasPreviousPosition && this.crossedRing(ring, playerPosition)) {
        ring.passed = true
        ring.passedAt = elapsedTime
        ring.mesh.material = this.passedMaterial
        collectedRings.push({ ringId: `ring-${ring.distance}`, position: ring.mesh.position.clone() })
        points += 1
      }
    }

    let nextRingDistance = Number.POSITIVE_INFINITY
    let onCourse = false
    let targetRing: BonusRing | undefined
    for (const ring of this.rings) {
      if (!ring.mesh.visible || ring.passed || ring.distance < progress || ring.distance >= nextRingDistance) continue

      targetRing = ring
      nextRingDistance = ring.distance
      const offset = (ring.distance / ringSpacing - 1) % HORIZONTAL_OFFSETS.length
      const horizontalDistance = playerHorizontal - HORIZONTAL_OFFSETS[offset]!
      const verticalDistance = playerVertical - VERTICAL_OFFSETS[offset]!
      onCourse = horizontalDistance * horizontalDistance + verticalDistance * verticalDistance <= RING_CLEARANCE * RING_CLEARANCE
    }

    for (const ring of this.rings) {
      if (!ring.passed && ring.mesh.material === this.onCourseMaterial && ring !== targetRing) {
        ring.mesh.material = this.ringMaterial
      }
    }
    if (targetRing) targetRing.mesh.material = onCourse ? this.onCourseMaterial : this.ringMaterial

    this.previousPosition.copy(playerPosition)
    this.hasPreviousPosition = true
    return { points, onCourse, collectedRings }
  }

  reset(): void {
    this.scenery.reset()
    this.nextRingDistance = GAME_CONFIG.environment.ringSpacing
    this.hasPreviousPosition = false
    for (const ring of this.rings) {
      ring.distance = 0
      ring.mesh.visible = false
    }
  }

  dispose(): void {
    this.scenery.dispose()
    this.root.removeFromParent()
    this.ringGeometry.dispose()
    this.ringMaterial.dispose()
    this.onCourseMaterial.dispose()
    this.passedMaterial.dispose()
  }

  private placeRing(ring: BonusRing): void {
    this.path.sample(ring.distance, this.frame)
    const offset = (ring.distance / GAME_CONFIG.environment.ringSpacing - 1) % HORIZONTAL_OFFSETS.length
    ring.mesh.position.copy(this.frame.position)
      .addScaledVector(this.frame.right, HORIZONTAL_OFFSETS[offset]!)
      .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + VERTICAL_OFFSETS[offset]!)
    this.backward.copy(this.frame.tangent).negate()
    this.ringMatrix.makeBasis(this.frame.right, this.frame.up, this.backward)
    ring.mesh.quaternion.setFromRotationMatrix(this.ringMatrix)
  }

  private crossedRing(ring: BonusRing, position: Vector3): boolean {
    this.path.sample(ring.distance, this.frame)
    const before = this.crossing.copy(this.previousPosition).sub(ring.mesh.position).dot(this.frame.tangent)
    const after = this.crossing.copy(position).sub(ring.mesh.position).dot(this.frame.tangent)
    if (before > 0 || after < 0 || after <= before) return false

    this.crossing.copy(this.previousPosition).lerp(position, -before / (after - before)).sub(ring.mesh.position)
    return this.crossing.lengthSq() <= RING_CLEARANCE * RING_CLEARANCE
  }
}
