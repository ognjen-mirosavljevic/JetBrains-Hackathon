import {
  BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, FogExp2, Group,
  HemisphereLight, MathUtils, Mesh, Scene, SphereGeometry, Vector3,
} from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { createRiverMaterial, createRockMaterial, createSkyMaterial } from './CanyonMaterials.ts'
import { BranchingFlightPath, createFlightPathFrame, dividerHalfWidth, forkSpread, type FlightPath, type FlightPathFrame } from './FlightPath.ts'

const WATER_LEVEL = -4.4
const CHUNK_LENGTH = 88
const CHUNK_COUNT = 10
const ROW_COUNT = 37

const BANK = [
  [0, -0.05], [1.4, 0], [3.5, 0.07], [5.8, 0.12], [6.8, 0.29], [8.2, 0.43],
  [10, 0.46], [11.2, 0.66], [13.7, 0.73], [15.4, 0.95], [19, 1], [25, 0.97],
  [34, 1.04], [47, 0.98], [61, 1.22], [79, 1.18], [103, 1.45], [134, 1.38],
]
const DIVIDER = [
  [-1, -0.04], [-0.91, 0.08], [-0.76, 0.21], [-0.66, 0.51], [-0.50, 0.67], [-0.42, 0.92],
  [-0.16, 1], [0.20, 0.99], [0.46, 0.88], [0.59, 0.65], [0.75, 0.42], [0.90, 0.11], [1, -0.04],
]

interface Section {
  readonly distance: number
  readonly frame: FlightPathFrame
  readonly spread: number
  readonly divider: number
}

interface CanyonChunk {
  readonly index: number
  readonly river: Mesh
  readonly rocks: Mesh
}

interface Surface {
  readonly positions: number[]
  readonly indices: number[]
  readonly shoreDistances: number[]
}

type SurfacePoint = [lateral: number, height: number, leftShore?: number, rightShore?: number]

export class CanyonScenery {
  private readonly root = new Group()
  private readonly waterTime = { value: 0 }
  private readonly riverMaterial = createRiverMaterial(this.waterTime)
  private readonly rockMaterial = createRockMaterial()
  private readonly sky = new Mesh(new SphereGeometry(620, 26, 16), createSkyMaterial())
  private readonly chunks: CanyonChunk[] = []
  private firstChunk = Number.NaN
  private path: FlightPath
  private readonly rowsPerChunk: number

  constructor(scene: Scene, parent: Group, path: FlightPath, rowsPerChunk = ROW_COUNT) {
    this.path = path
    this.rowsPerChunk = rowsPerChunk
    scene.background = new Color(0x151022)
    scene.fog = new FogExp2(0x392236, 0.0035)
    const fill = new HemisphereLight(0xdcd4ff, 0x592438, 1.62)
    const sun = new DirectionalLight(0xffe5ca, 2.35)
    sun.position.set(-43, 36, -70)
    this.sky.renderOrder = -1
    this.root.add(fill, sun, this.sky)
    parent.add(this.root)
  }

  setPath(path: FlightPath): void {
    this.path = path
    this.reset()
  }

  update(progress: number, playerPosition: Vector3, elapsedTime: number): void {
    this.waterTime.value = elapsedTime
    this.sky.position.copy(playerPosition)

    const firstChunk = Math.floor(progress / CHUNK_LENGTH) - 1
    if (firstChunk === this.firstChunk) return
    this.firstChunk = firstChunk
    for (let index = firstChunk; index < firstChunk + CHUNK_COUNT; index += 1) {
      const slot = MathUtils.euclideanModulo(index, CHUNK_COUNT)
      const previous = this.chunks[slot]
      if (previous?.index === index) continue
      if (previous) this.disposeChunk(previous)
      this.chunks[slot] = this.createChunk(index)
    }
  }

  reset(): void {
    this.chunks.forEach((chunk) => this.disposeChunk(chunk))
    this.chunks.length = 0
    this.firstChunk = Number.NaN
  }

  dispose(): void {
    this.reset()
    this.sky.geometry.dispose()
    this.sky.material.dispose()
    this.riverMaterial.dispose()
    this.rockMaterial.dispose()
    this.root.removeFromParent()
  }

  private createChunk(index: number): CanyonChunk {
    const canyon = this.path instanceof BranchingFlightPath ? this.path : null
    const sections = Array.from({ length: this.rowsPerChunk }, (_, row): Section => {
      const distance = (index + row / (this.rowsPerChunk - 1)) * CHUNK_LENGTH
      const frame = createFlightPathFrame()
      if (canyon) {
        canyon.sampleCenterline(distance, frame)
        // Sections share the same longitudinal coordinate as the plane and all three routes.
        frame.right.set(1, 0, 0)
      } else {
        this.path.sample(distance, frame)
      }
      const fork = canyon?.forkAt(distance)
      const spread = fork ? forkSpread(fork, distance) : 0
      return { distance, frame, spread, divider: dividerHalfWidth(spread) }
    })

    const water: Surface = { positions: [], indices: [], shoreDistances: [] }
    const rock: Surface = { positions: [], indices: [], shoreDistances: [] }
    for (const channel of [-1, 0, 1]) {
      appendStrip(water, sections, 2, (section, column) => this.riverPoint(section, channel, column))
    }
    const hasDividers = sections.some((section) => section.divider > 0)
    for (const side of [-1, 1]) {
      appendStrip(rock, sections, BANK.length, (section, column) => this.bankPoint(section, side, column))
      if (hasDividers) {
        appendStrip(rock, sections, DIVIDER.length, (section, column) => this.dividerPoint(section, side, column))
      }
    }

    const river = new Mesh(surfaceGeometry(water), this.riverMaterial)
    const rocks = new Mesh(surfaceGeometry(rock), this.rockMaterial)
    this.root.add(river, rocks)
    return { index, river, rocks }
  }

  private riverPoint({ spread, divider }: Section, channel: number, column: number): SurfacePoint {
    const bank = GAME_CONFIG.environment.riverHalfWidth + spread + 2.7
    const dividerPosition = spread / 2
    const inset = Math.max(0, divider - 1.2)
    const from = channel === -1 ? -bank : (channel === 0 ? -dividerPosition : dividerPosition) + inset
    const to = channel === 1 ? bank : (channel === 0 ? dividerPosition : -dividerPosition) - inset
    const maskedShore = 12 * (1 - MathUtils.smoothstep(divider, 0.5, 4))
    return [
      column === 0 ? from : to,
      WATER_LEVEL,
      column * (to - from) + (channel === -1 ? 0 : maskedShore),
      (1 - column) * (to - from) + (channel === 1 ? 0 : maskedShore),
    ]
  }

  private bankPoint({ distance, spread }: Section, side: number, column: number): SurfacePoint {
    const [width, elevation] = BANK[column]!
    const height = 26 + 5.6 * Math.sin(distance * 0.023 + side * 2.1) + 3.3 * Math.cos(distance * 0.051 + side)
    const erosion = Math.sin(distance * 0.155 + width * 0.41) + Math.sin(distance * 0.043 - width * 0.27 + side) * 1.3
    const ridges = Math.sin(distance * 0.032 + width * 0.13 + side) * MathUtils.smoothstep(width, 22, 88) * 9
    return [
      side * (GAME_CONFIG.environment.riverHalfWidth + spread + width + erosion * Math.min(width * 0.12, 1)),
      WATER_LEVEL + elevation * (height + erosion * 1.35) + ridges,
    ]
  }

  private dividerPoint({ distance, spread, divider }: Section, side: number, column: number): SurfacePoint {
    const [width, elevation] = DIVIDER[column]!
    const height = (21 + 3.1 * Math.sin(distance * 0.073 + side) + 2.4 * Math.sin(distance * 0.18 + side * 3))
      * MathUtils.smoothstep(spread, 19, 53)
    const ridge = Math.sin(distance * 0.104 + column * 0.71 + side) * 0.1 * (1 - width * width)
    return [side * spread / 2 + divider * (width + ridge), WATER_LEVEL + elevation * height - 0.22]
  }

  private disposeChunk(chunk: CanyonChunk): void {
    for (const mesh of [chunk.river, chunk.rocks]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
  }
}

function appendStrip(
  surface: Surface,
  sections: readonly Section[],
  columns: number,
  sample: (section: Section, column: number) => SurfacePoint,
): void {
  const firstVertex = surface.positions.length / 3
  for (const [row, section] of sections.entries()) {
    const { position, right, up } = section.frame
    for (let column = 0; column < columns; column += 1) {
      const [lateral, height, leftShore, rightShore] = sample(section, column)
      surface.positions.push(
        position.x + right.x * lateral + up.x * height,
        position.y + right.y * lateral + up.y * height,
        position.z + right.z * lateral + up.z * height,
      )
      if (leftShore !== undefined && rightShore !== undefined) surface.shoreDistances.push(leftShore, rightShore)
      if (row === sections.length - 1 || column === columns - 1) continue
      const vertex = firstVertex + row * columns + column
      const next = vertex + columns
      surface.indices.push(vertex, vertex + 1, next, vertex + 1, next + 1, next)
    }
  }
}

function surfaceGeometry(surface: Surface): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(surface.positions, 3))
  if (surface.shoreDistances.length > 0) {
    geometry.setAttribute('uv', new Float32BufferAttribute(surface.shoreDistances, 2))
  }
  geometry.setIndex(surface.indices)
  return geometry
}
