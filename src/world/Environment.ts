import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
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
  private readonly frame = createFlightPathFrame()
  private readonly backward = new Vector3()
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
  }

  setPath(path: FlightPath): void { this.path = path }

  update(progress: number): void {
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
    const ringGeometry = this.track(new TorusGeometry(5.25, 0.24, 14, 64))
    const floorGeometry = this.track(new BoxGeometry(25, 0.12, 7))
    const dashGeometry = this.track(new BoxGeometry(0.1, 0.04, 4.2))
    const cyan = this.material(0x1a8daa, 0x2bdcff, 2.2)
    const magenta = this.material(0x8a236f, 0xff35bf, 2)
    const floor = this.material(0x091629, 0x07101f, 0.15)
    const lane = this.material(0x557896, 0x4ccfff, 0.9)

    for (let index = 0; index < GAME_CONFIG.environment.markerCount; index += 1) {
      const marker = new Group()
      const accent = index % 2 === 0 ? cyan : magenta
      const ring = new Mesh(ringGeometry, accent)
      const floorPanel = new Mesh(floorGeometry, floor)
      const leftDash = new Mesh(dashGeometry, lane)
      const rightDash = new Mesh(dashGeometry, lane)

      const horizontalOffset = [0, -2.6, 2.6, 0][index % 4] ?? 0
      const verticalOffset = [2.25, 1.4, 3.1, 2.25][index % 4] ?? 2.25
      ring.name = `flight-ring-${index}`
      ring.position.set(horizontalOffset, verticalOffset, 0)
      floorPanel.position.set(0, -3.84, 0)
      leftDash.position.set(-5.5, -3.76, 0)
      rightDash.position.set(5.5, -3.76, 0)
      marker.add(ring, floorPanel, leftDash, rightDash)
      this.markers.push(marker)
      this.root.add(marker)
    }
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
