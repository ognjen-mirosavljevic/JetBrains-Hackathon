import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Scene,
  TorusGeometry,
  Vector3,
} from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { createFlightPathFrame, type FlightPath } from './FlightPath.ts'

export class Environment {
  private readonly scene: Scene
  private path: FlightPath
  private readonly root = new Group()
  private readonly markers: Group[] = []
  private readonly rings: { readonly mesh: Mesh; readonly originalMaterial: MeshStandardMaterial; readonly passedMaterial: MeshStandardMaterial; distance: number; active: boolean; passed: boolean }[] = []
  private readonly frame = createFlightPathFrame()
  private readonly backward = new Vector3()
  private readonly ringMatrix = new Matrix4()
  private readonly relativePlayerPosition = new Vector3()
  private readonly horizontalOffsets = [0, -3.5, 3.8, -1.5, 4.1, -3.8, 1.6]
  private readonly verticalOffsets = [0, 1.4, -1.1, 2.1, -1.7, 0.8, -2.2]
  private readonly geometries: BufferGeometry[] = []
  private readonly materials: MeshStandardMaterial[] = []
  private readonly lights: Object3D[] = []

  constructor(scene: Scene, path: FlightPath) {
    this.scene = scene
    this.path = path
    this.root.name = 'flight-environment'
    this.scene.add(this.root)
    this.createLighting()
    this.createCorridorMarkers()
    this.createRings()
  }

  setPath(path: FlightPath): void { this.path = path }

  update(progress: number, playerPosition: Vector3): number {
    const spacing = GAME_CONFIG.environment.markerSpacing
    const startDistance = Math.floor(progress / spacing) * spacing - spacing * 2
    this.markers.forEach((marker, index) => {
      const distance = startDistance + index * spacing
      this.path.sample(distance, this.frame)
      marker.position.copy(this.frame.position)
      this.backward.copy(this.frame.tangent).negate()
      marker.matrix.makeBasis(this.frame.right, this.frame.up, this.backward)
      marker.quaternion.setFromRotationMatrix(marker.matrix)
    })

    let ringsPassed = 0
    this.rings.forEach((ring) => {
      if (!ring.active) return

      this.path.sample(ring.distance, this.frame)
      const offsetIndex = (Math.round(ring.distance / GAME_CONFIG.environment.ringSpacing) - 1) % this.horizontalOffsets.length
      ring.mesh.position.copy(this.frame.position)
        .addScaledVector(this.frame.right, this.horizontalOffsets[offsetIndex] ?? 0)
        .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + (this.verticalOffsets[offsetIndex] ?? 0))
      this.backward.copy(this.frame.tangent).negate()
      this.ringMatrix.makeBasis(this.frame.right, this.frame.up, this.backward)
      ring.mesh.quaternion.setFromRotationMatrix(this.ringMatrix)

      const distancePassed = progress - ring.distance
      if (ring.passed) {
        if (distancePassed > GAME_CONFIG.environment.ringSpacing / 2) this.retireRing(ring)
        return
      }

      if (distancePassed >= 0 && distancePassed <= GAME_CONFIG.flight.forwardSpeed * GAME_CONFIG.simulation.maxDeltaTime + 0.1) {
        this.relativePlayerPosition.copy(playerPosition).sub(ring.mesh.position)
        const horizontalDistance = this.relativePlayerPosition.dot(this.frame.right)
        const verticalDistance = this.relativePlayerPosition.dot(this.frame.up)
        const safeRadius = GAME_CONFIG.environment.ringRadius - 0.8
        if (horizontalDistance * horizontalDistance + verticalDistance * verticalDistance <= safeRadius * safeRadius) {
          ring.passed = true
          ring.mesh.material = ring.passedMaterial
          ringsPassed += 1
          return
        }
      }

      if (distancePassed > GAME_CONFIG.environment.ringSpacing / 2) this.retireRing(ring)
    })

    this.spawnRings()
    return ringsPassed
  }

  reset(): void {
    this.rings.forEach((ring) => this.retireRing(ring))
    this.rings.forEach((ring) => { ring.distance = 0 })
    this.spawnRings()
  }

  dispose(): void {
    this.root.removeFromParent()
    this.lights.forEach((light) => light.removeFromParent())
    this.geometries.forEach((geometry) => geometry.dispose())
    this.materials.forEach((material) => material.dispose())
  }

  private createLighting(): void {
    const ambient = new AmbientLight(0x8bb8ff, 1.15)
    const sun = new DirectionalLight(0xeaf6ff, 3.4)
    sun.position.set(-18, 28, 12)
    const cyanGlow = new PointLight(0x36d9ff, 32, 55, 1.8)
    cyanGlow.position.set(-10, 4, -12)
    const magentaGlow = new PointLight(0xff2bbf, 26, 48, 1.8)
    magentaGlow.position.set(11, 1, -28)
    this.lights.push(ambient, sun, cyanGlow, magentaGlow)
    this.scene.add(...this.lights)
  }

  private createCorridorMarkers(): void {
    const floorGeometry = this.track(new BoxGeometry(25, 0.12, 7))
    const dashGeometry = this.track(new BoxGeometry(0.1, 0.04, 4.2))
    const floor = this.material(0x091629, 0x07101f, 0.15)
    const lane = this.material(0x557896, 0x4ccfff, 0.9)

    for (let index = 0; index < GAME_CONFIG.environment.markerCount; index += 1) {
      const marker = new Group()
      const floorPanel = new Mesh(floorGeometry, floor)
      const leftDash = new Mesh(dashGeometry, lane)
      const rightDash = new Mesh(dashGeometry, lane)

      floorPanel.position.set(0, -3.84, 0)
      leftDash.position.set(-5.5, -3.76, 0)
      rightDash.position.set(5.5, -3.76, 0)
      marker.add(floorPanel, leftDash, rightDash)
      this.markers.push(marker)
      this.root.add(marker)
    }
  }

  private createRings(): void {
    const geometry = this.track(new TorusGeometry(GAME_CONFIG.environment.ringRadius, 0.24, 14, 64))
    const cyan = this.material(0x1a8daa, 0x2bdcff, 2.2)
    const magenta = this.material(0x8a236f, 0xff35bf, 2)
    const green = this.material(0x176b38, 0x33ff75, 3)

    for (let index = 0; index < GAME_CONFIG.environment.ringAheadCount; index += 1) {
      const originalMaterial = index % 2 === 0 ? cyan : magenta
      const mesh = new Mesh(geometry, originalMaterial)
      mesh.name = `flight-ring-${index + 1}`
      this.rings.push({ mesh, originalMaterial, passedMaterial: green, distance: 0, active: false, passed: false })
      this.root.add(mesh)
    }

    this.spawnRings()
  }

  private spawnRings(): void {
    const spacing = GAME_CONFIG.environment.ringSpacing
    const nextIndex = this.rings.reduce((maximum, ring) => Math.max(maximum, Math.round(ring.distance / spacing)), 0)
    let index = nextIndex

    this.rings.forEach((ring) => {
      if (ring.active) return
      index += 1
      ring.distance = index * spacing
      ring.active = true
      ring.passed = false
      ring.mesh.material = ring.originalMaterial
      ring.mesh.visible = true
      ring.mesh.name = `flight-ring-${index}`
      this.path.sample(ring.distance, this.frame)
      const offsetIndex = (index - 1) % this.horizontalOffsets.length
      ring.mesh.position.copy(this.frame.position)
        .addScaledVector(this.frame.right, this.horizontalOffsets[offsetIndex] ?? 0)
        .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + (this.verticalOffsets[offsetIndex] ?? 0))
      this.backward.copy(this.frame.tangent).negate()
      this.ringMatrix.makeBasis(this.frame.right, this.frame.up, this.backward)
      ring.mesh.quaternion.setFromRotationMatrix(this.ringMatrix)
    })
  }

  private retireRing(ring: { readonly mesh: Mesh; distance: number; active: boolean }): void {
    ring.active = false
    ring.mesh.visible = false
  }

  private track<T extends BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry)
    return geometry
  }

  private material(color: number, emissive: number, emissiveIntensity: number): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ color: new Color(color), emissive: new Color(emissive), emissiveIntensity, roughness: 0.48, metalness: 0.35 })
    this.materials.push(material)
    return material
  }
}
