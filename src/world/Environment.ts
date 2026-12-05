import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  FogExp2,
  Group,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Material,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  SphereGeometry,
  Texture,
  TorusGeometry,
  UnsignedByteType,
  Vector3,
} from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { createFlightPathFrame, type FlightPath } from './FlightPath.ts'

interface CanyonChunk {
  readonly group: Group
  readonly river: Mesh
  readonly leftWall: Mesh
  readonly rightWall: Mesh
  distance: number
}

const CANYON_LONGITUDINAL_SEGMENTS = 16
const CANYON_WALL_PROFILE_SEGMENTS = 16
const CANYON_RIVER_WIDTH_SEGMENTS = 12
const ROCK_TEXTURE_SIZE = 512

export class Environment {
  private readonly scene: Scene
  private path: FlightPath
  private readonly root = new Group()
  private readonly markers: Group[] = []
  private readonly canyonChunks: CanyonChunk[] = []
  private readonly cloudBanks: { readonly group: Group; readonly lateralOffset: number; readonly height: number }[] = []
  private readonly rings: { readonly mesh: Mesh; readonly originalMaterial: MeshStandardMaterial; readonly passedMaterial: MeshStandardMaterial; distance: number; active: boolean; passed: boolean }[] = []
  private readonly frame = createFlightPathFrame()
  private readonly backward = new Vector3()
  private readonly ringMatrix = new Matrix4()
  private readonly relativePlayerPosition = new Vector3()
  private readonly surfaceFrame = createFlightPathFrame()
  private readonly beforePoint = new Vector3()
  private readonly afterPoint = new Vector3()
  private readonly acrossPoint = new Vector3()
  private readonly normal = new Vector3()
  private readonly surfacePoint = new Vector3()
  private readonly sunlightOffset = new Vector3(-80, 130, 45)
  private readonly waterTime = { value: 0 }
  private sunlight?: DirectionalLight
  private sky?: Mesh
  private readonly geometries: BufferGeometry[] = []
  private readonly materials: Material[] = []
  private readonly textures: Texture[] = []
  private readonly lights: Object3D[] = []

  constructor(scene: Scene, path: FlightPath) {
    this.scene = scene
    this.path = path
    this.root.name = 'flight-environment'
    this.scene.add(this.root)
    this.createLighting()
    if (GAME_CONFIG.environment.visualStyle === 'track') this.createCorridorMarkers()
    else this.createCanyonScenery()
    this.createRings()
  }

  setPath(path: FlightPath): void {
    this.path = path
    this.canyonChunks.forEach((chunk) => this.writeCanyonChunk(chunk, chunk.distance))
    if (this.sunlight) this.sunlight.shadow.needsUpdate = true
  }

  update(progress: number, playerPosition: Vector3, elapsedTime = 0): number {
    if (GAME_CONFIG.environment.visualStyle === 'track') this.updateTrackMarkers(progress)
    else this.updateCanyonScenery(progress, playerPosition, elapsedTime)

    let ringsPassed = 0
    this.rings.forEach((ring) => {
      if (!ring.active) return

      this.path.sample(ring.distance, this.frame)
      const offsetIndex = (Math.round(ring.distance / GAME_CONFIG.environment.ringSpacing) - 1) % GAME_CONFIG.environment.ringHorizontalOffsets.length
      ring.mesh.position.copy(this.frame.position)
        .addScaledVector(this.frame.right, GAME_CONFIG.environment.ringHorizontalOffsets[offsetIndex] ?? 0)
        .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + (GAME_CONFIG.environment.ringVerticalOffsets[offsetIndex] ?? 0))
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
        const safeRadius = GAME_CONFIG.environment.ringRadius - GAME_CONFIG.environment.ringCollisionMargin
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
    this.waterTime.value = 0
    const spacing = GAME_CONFIG.environment.markerSpacing
    this.canyonChunks.forEach((chunk, index) => {
      chunk.distance = (index - GAME_CONFIG.environment.canyonBehindChunks) * spacing
      this.writeCanyonChunk(chunk, chunk.distance)
    })
    if (this.sunlight) this.sunlight.shadow.needsUpdate = true
    this.rings.forEach((ring) => this.retireRing(ring))
    this.rings.forEach((ring) => { ring.distance = 0 })
    this.spawnRings()
  }

  dispose(): void {
    this.root.removeFromParent()
    this.lights.forEach((light) => light.removeFromParent())
    this.geometries.forEach((geometry) => geometry.dispose())
    this.materials.forEach((material) => material.dispose())
    this.textures.forEach((texture) => texture.dispose())
  }

  private createLighting(): void {
    if (GAME_CONFIG.environment.visualStyle === 'canyon') {
      this.scene.background = new Color(0x8bc9f2)
      this.scene.fog = new FogExp2(0x9bc9e6, GAME_CONFIG.environment.canyonFogDensity)
      const skyFill = new HemisphereLight(0xd8efff, 0x70513c, 1.8)
      const sunlight = new DirectionalLight(0xffe6bc, 2.8)
      sunlight.castShadow = true
      sunlight.shadow.mapSize.set(1024, 1024)
      sunlight.shadow.camera.left = -72
      sunlight.shadow.camera.right = 72
      sunlight.shadow.camera.top = 78
      sunlight.shadow.camera.bottom = -78
      sunlight.shadow.camera.near = 0.1
      sunlight.shadow.camera.far = 250
      sunlight.shadow.camera.updateProjectionMatrix()
      sunlight.shadow.bias = -0.00015
      sunlight.shadow.normalBias = 0.035
      sunlight.position.copy(this.sunlightOffset)
      this.sunlight = sunlight
      this.lights.push(skyFill, sunlight, sunlight.target)
      this.scene.add(...this.lights)
      return
    }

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

  private updateTrackMarkers(progress: number): void {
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

  private createCanyonScenery(): void {
    this.createSkyDome()

    const rockTextures = this.createRockTextures()
    const spacing = GAME_CONFIG.environment.markerSpacing
    const riverMaterial = new MeshPhysicalMaterial({
      color: 0x78b5c3,
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    })
    riverMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.waterTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vWaterUv;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvWaterUv = uv;\ntransformed.y += sin(position.x * 0.19 + position.z * 0.075 + uTime * 1.25) * 0.035 + sin(position.x * 0.08 - position.z * 0.16 + uTime * 0.8) * 0.022;',
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vWaterUv;')
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\nfloat waterGlint = smoothstep(0.975, 1.0, sin(vWaterUv.y * 19.0 - uTime * 2.2 + sin(vWaterUv.x * 1.6)) * 0.5 + 0.5);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.94, 0.98), waterGlint * 0.2);',
        )
    }
    riverMaterial.customProgramCacheKey = () => 'canyon-river-water-v2'
    this.materials.push(riverMaterial)

    const rockMaterial = new MeshStandardMaterial({
      color: 0xffffff,
      map: rockTextures.color,
      normalMap: rockTextures.normal,
      roughnessMap: rockTextures.roughness,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.01,
      side: DoubleSide,
    })
    rockMaterial.normalScale.set(0.75, 0.75)
    this.materials.push(rockMaterial)
    const cloudMaterial = new MeshStandardMaterial({ color: 0xf3f8ff, roughness: 1, transparent: true, opacity: 0.82, depthWrite: false })
    this.materials.push(cloudMaterial)
    const cloudGeometry = this.track(new SphereGeometry(1, 9, 7))

    for (let index = 0; index < GAME_CONFIG.environment.canyonChunkCount; index += 1) {
      const group = new Group()
      group.name = `canyon-chunk-${index}`
      const river = new Mesh(this.createSurfaceGeometry(CANYON_LONGITUDINAL_SEGMENTS, CANYON_RIVER_WIDTH_SEGMENTS), riverMaterial)
      river.name = 'animated-river'
      river.receiveShadow = true
      const leftWall = new Mesh(this.createSurfaceGeometry(CANYON_LONGITUDINAL_SEGMENTS, CANYON_WALL_PROFILE_SEGMENTS), rockMaterial)
      const rightWall = new Mesh(this.createSurfaceGeometry(CANYON_LONGITUDINAL_SEGMENTS, CANYON_WALL_PROFILE_SEGMENTS), rockMaterial)
      leftWall.name = 'left-canyon-wall'
      rightWall.name = 'right-canyon-wall'
      leftWall.castShadow = true
      leftWall.receiveShadow = true
      rightWall.castShadow = true
      rightWall.receiveShadow = true
      group.add(river, leftWall, rightWall)
      this.root.add(group)
      const chunk = {
        group,
        river,
        leftWall,
        rightWall,
        distance: (index - GAME_CONFIG.environment.canyonBehindChunks) * spacing,
      }
      this.canyonChunks.push(chunk)
      this.writeCanyonChunk(chunk, chunk.distance)
    }

    for (let index = 0; index < 8; index += 1) {
      const group = new Group()
      group.name = `canyon-cloud-bank-${index}`
      const count = 4 + (index % 3)
      for (let blob = 0; blob < count; blob += 1) {
        const cloud = new Mesh(cloudGeometry, cloudMaterial)
        const seed = index * 13 + blob * 7 + 1
        cloud.position.set(this.noise(seed) * 5, this.noise(seed + 2) * 1.8, this.noise(seed + 4) * 5)
        cloud.scale.set(4 + this.noise(seed + 6) * 5, 1.4 + this.noise(seed + 8) * 1.4, 2.8 + this.noise(seed + 10) * 3.5)
        group.add(cloud)
      }
      this.root.add(group)
      this.cloudBanks.push({ group, lateralOffset: (index % 2 === 0 ? -1 : 1) * (40 + index * 2), height: 30 + (index % 3) * 4 })
    }
  }

  private createRockTextures(): { readonly color: DataTexture; readonly normal: DataTexture; readonly roughness: DataTexture } {
    const size = ROCK_TEXTURE_SIZE
    const pixelCount = size * size
    const heights = new Float32Array(pixelCount)
    const colorData = new Uint8Array(pixelCount * 4)
    const normalData = new Uint8Array(pixelCount * 4)
    const roughnessData = new Uint8Array(pixelCount * 4)

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const index = y * size + x
        const u = x / size
        const v = y / size
        const broad = this.periodicNoise2D(u, v, 7, 5, 11)
        const grain = this.periodicNoise2D(u, v, 42, 34, 23)
        const fine = this.periodicNoise2D(u, v, 112, 88, 37)
        const warp = (this.periodicNoise2D(u, v, 8, 6, 41) - 0.5) * 0.85
        const strata = Math.sin((v * 19 + warp) * Math.PI * 2)
        const fractureNoise = this.periodicNoise2D(u, v, 56, 42, 59)
        const fracture = 1 - this.smoothstep(0.006, 0.026, Math.abs(fractureNoise - 0.5))
        const height = strata * 0.16 + (broad - 0.5) * 0.34 + (grain - 0.5) * 0.11 - fracture * 0.045
        heights[index] = height

        const tone = Math.max(0, Math.min(1, 0.43 + broad * 0.28 + grain * 0.19 + fine * 0.1 + strata * 0.055 - fracture * 0.08))
        const offset = index * 4
        colorData[offset] = Math.round(92 + tone * 118)
        colorData[offset + 1] = Math.round(55 + tone * 91 + Math.max(0, strata) * 7)
        colorData[offset + 2] = Math.round(35 + tone * 65)
        colorData[offset + 3] = 255
        const roughness = Math.round(205 - fracture * 18 + (fine - 0.5) * 18)
        roughnessData[offset] = roughness
        roughnessData[offset + 1] = roughness
        roughnessData[offset + 2] = roughness
        roughnessData[offset + 3] = 255
      }
    }

    for (let y = 0; y < size; y += 1) {
      const previousY = (y + size - 1) % size
      const nextY = (y + 1) % size
      for (let x = 0; x < size; x += 1) {
        const previousX = (x + size - 1) % size
        const nextX = (x + 1) % size
        const index = y * size + x
        let normalX = -(heights[y * size + nextX]! - heights[y * size + previousX]!) * 3.2
        let normalY = -(heights[nextY * size + x]! - heights[previousY * size + x]!) * 3.2
        const length = Math.sqrt(normalX * normalX + normalY * normalY + 1)
        normalX /= length
        normalY /= length
        const normalZ = 1 / length
        const offset = index * 4
        normalData[offset] = Math.round((normalX * 0.5 + 0.5) * 255)
        normalData[offset + 1] = Math.round((normalY * 0.5 + 0.5) * 255)
        normalData[offset + 2] = Math.round((normalZ * 0.5 + 0.5) * 255)
        normalData[offset + 3] = 255
      }
    }

    const createTexture = (data: Uint8Array): DataTexture => {
      const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
      texture.wrapS = RepeatWrapping
      texture.wrapT = RepeatWrapping
      texture.generateMipmaps = true
      texture.minFilter = LinearMipmapLinearFilter
      texture.magFilter = LinearFilter
      texture.anisotropy = 4
      texture.needsUpdate = true
      this.textures.push(texture)
      return texture
    }

    const color = createTexture(colorData)
    color.colorSpace = SRGBColorSpace
    return { color, normal: createTexture(normalData), roughness: createTexture(roughnessData) }
  }

  private createSurfaceGeometry(longitudinalSegments: number, profileSegments: number): BufferGeometry {
    const vertexCount = (longitudinalSegments + 1) * (profileSegments + 1)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertexCount * 3), 3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(vertexCount * 3), 3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(vertexCount * 2), 2).setUsage(DynamicDrawUsage))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(vertexCount * 3), 3).setUsage(DynamicDrawUsage))

    const indices: number[] = []
    for (let row = 0; row < longitudinalSegments; row += 1) {
      for (let column = 0; column < profileSegments; column += 1) {
        const a = row * (profileSegments + 1) + column
        const b = a + profileSegments + 1
        indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    geometry.setIndex(indices)
    return this.track(geometry)
  }

  private writeCanyonChunk(chunk: CanyonChunk, startDistance: number): void {
    const endDistance = startDistance + GAME_CONFIG.environment.markerSpacing
    this.writeRiverSurface(chunk.river.geometry as BufferGeometry, startDistance, endDistance)
    this.writeWallSurface(chunk.leftWall.geometry as BufferGeometry, startDistance, endDistance, -1)
    this.writeWallSurface(chunk.rightWall.geometry as BufferGeometry, startDistance, endDistance, 1)
    chunk.group.updateMatrix()
  }

  private writeRiverSurface(geometry: BufferGeometry, startDistance: number, endDistance: number): void {
    const positions = geometry.getAttribute('position') as BufferAttribute
    const normals = geometry.getAttribute('normal') as BufferAttribute
    const uvs = geometry.getAttribute('uv') as BufferAttribute
    const colors = geometry.getAttribute('color') as BufferAttribute
    const longitudinalSegments = CANYON_LONGITUDINAL_SEGMENTS
    const profileSegments = CANYON_RIVER_WIDTH_SEGMENTS
    const segmentLength = (endDistance - startDistance) / longitudinalSegments
    const halfWidth = GAME_CONFIG.environment.canyonRiverHalfWidth

    for (let row = 0; row <= longitudinalSegments; row += 1) {
      const distance = startDistance + row * segmentLength
      this.path.sample(distance, this.surfaceFrame)
      for (let column = 0; column <= profileSegments; column += 1) {
        const lateral = ((column / profileSegments) * 2 - 1) * halfWidth
        const height = -2.62 + Math.sin(distance * 0.026 + lateral * 0.18) * 0.035
        this.surfacePoint.copy(this.surfaceFrame.position)
          .addScaledVector(this.surfaceFrame.right, lateral)
          .addScaledVector(this.surfaceFrame.up, height)
        const vertex = row * (profileSegments + 1) + column
        positions.setXYZ(vertex, this.surfacePoint.x, this.surfacePoint.y, this.surfacePoint.z)
        uvs.setXY(vertex, lateral / 9, distance / 12)
        colors.setXYZ(vertex, 0.9, 0.97, 1)
      }
    }

    this.writeGridNormals(positions, normals, longitudinalSegments, profileSegments, startDistance, segmentLength, (distance, profile, target) => {
      const lateral = ((profile / profileSegments) * 2 - 1) * halfWidth
      this.path.sample(distance, this.surfaceFrame)
      target.copy(this.surfaceFrame.position)
        .addScaledVector(this.surfaceFrame.right, lateral)
        .addScaledVector(this.surfaceFrame.up, -2.62 + Math.sin(distance * 0.026 + lateral * 0.18) * 0.035)
    })
    this.finishSurfaceGeometry(geometry)
  }

  private writeWallSurface(geometry: BufferGeometry, startDistance: number, endDistance: number, side: number): void {
    const positions = geometry.getAttribute('position') as BufferAttribute
    const normals = geometry.getAttribute('normal') as BufferAttribute
    const uvs = geometry.getAttribute('uv') as BufferAttribute
    const colors = geometry.getAttribute('color') as BufferAttribute
    const longitudinalSegments = CANYON_LONGITUDINAL_SEGMENTS
    const profileSegments = CANYON_WALL_PROFILE_SEGMENTS
    const segmentLength = (endDistance - startDistance) / longitudinalSegments

    for (let row = 0; row <= longitudinalSegments; row += 1) {
      const distance = startDistance + row * segmentLength
      this.path.sample(distance, this.surfaceFrame)
      for (let column = 0; column <= profileSegments; column += 1) {
        const profile = column / profileSegments
        this.wallSurfacePoint(distance, profile, side, this.surfaceFrame, this.surfacePoint)
        const vertex = row * (profileSegments + 1) + column
        positions.setXYZ(vertex, this.surfacePoint.x, this.surfacePoint.y, this.surfacePoint.z)
        uvs.setXY(vertex, profile * 2.2, distance / 28)
        const shade = 0.86 + this.valueNoise2D(distance * 0.12, profile * 4.5, side * 31 + 79) * 0.16
        colors.setXYZ(vertex, shade, shade * 0.99, shade * 0.95)
      }
    }

    this.writeGridNormals(positions, normals, longitudinalSegments, profileSegments, startDistance, segmentLength, (distance, profile, target) => {
      this.path.sample(distance, this.surfaceFrame)
      this.wallSurfacePoint(distance, profile / profileSegments, side, this.surfaceFrame, target)
    })
    this.finishSurfaceGeometry(geometry)
  }

  private writeGridNormals(
    positions: BufferAttribute,
    normals: BufferAttribute,
    longitudinalSegments: number,
    profileSegments: number,
    startDistance: number,
    segmentLength: number,
    samplePoint: (distance: number, profile: number, target: Vector3) => void,
  ): void {
    const stride = profileSegments + 1
    for (let row = 0; row <= longitudinalSegments; row += 1) {
      const distance = startDistance + row * segmentLength
      for (let column = 0; column <= profileSegments; column += 1) {
        const vertex = row * stride + column
        if (row === 0) samplePoint(distance - segmentLength, column, this.beforePoint)
        else this.beforePoint.fromBufferAttribute(positions, (row - 1) * stride + column)
        if (row === longitudinalSegments) samplePoint(distance + segmentLength, column, this.afterPoint)
        else this.afterPoint.fromBufferAttribute(positions, (row + 1) * stride + column)
        if (column === 0) this.acrossPoint.fromBufferAttribute(positions, vertex + 1).sub(this.surfacePoint.fromBufferAttribute(positions, vertex))
        else if (column === profileSegments) this.acrossPoint.fromBufferAttribute(positions, vertex).sub(this.surfacePoint.fromBufferAttribute(positions, vertex - 1))
        else this.acrossPoint.fromBufferAttribute(positions, vertex + 1).sub(this.surfacePoint.fromBufferAttribute(positions, vertex - 1))
        this.normal.crossVectors(this.acrossPoint, this.afterPoint.sub(this.beforePoint)).normalize()
        if (this.normal.lengthSq() < 0.5) this.normal.set(0, 1, 0)
        normals.setXYZ(vertex, this.normal.x, this.normal.y, this.normal.z)
      }
    }
  }

  private wallSurfacePoint(distance: number, profile: number, side: number, frame: ReturnType<typeof createFlightPathFrame>, target: Vector3): void {
    const macro = this.valueNoise2D(distance * 0.018, profile * 1.35, 101)
    const crags = this.valueNoise2D(distance * 0.075, profile * 4.6, 137)
    const erosion = this.valueNoise2D(distance * 0.24, profile * 8.2, 173) - 0.5
    const strataNoise = this.valueNoise2D(distance * 0.045, profile * 0.7, 199)
    const strata = Math.sin((profile * 17 + strataNoise * 0.8) * Math.PI * 2)
    const height = GAME_CONFIG.environment.canyonCliffHeight + (macro - 0.5) * 7 + (crags - 0.5) * 2.4
    const lateral = side * (GAME_CONFIG.environment.canyonWallBaseHalfWidth + profile * (5.2 + (macro - 0.5) * 2.4) + (crags - 0.5) * Math.sin(profile * Math.PI) * 0.75)
    const vertical = -3.35 + profile * height + erosion * Math.sin(profile * Math.PI) * 0.9 + strata * Math.sin(profile * Math.PI) * 0.11
    target.copy(frame.position)
      .addScaledVector(frame.right, lateral)
      .addScaledVector(frame.up, vertical)
  }

  private finishSurfaceGeometry(geometry: BufferGeometry): void {
    const positions = geometry.getAttribute('position') as BufferAttribute
    const normals = geometry.getAttribute('normal') as BufferAttribute
    const uvs = geometry.getAttribute('uv') as BufferAttribute
    const colors = geometry.getAttribute('color') as BufferAttribute
    positions.needsUpdate = true
    normals.needsUpdate = true
    uvs.needsUpdate = true
    colors.needsUpdate = true
    geometry.computeBoundingSphere()
  }

  private periodicNoise2D(x: number, y: number, cellsX: number, cellsY: number, seed: number): number {
    const scaledX = x * cellsX
    const scaledY = y * cellsY
    const x0 = Math.floor(scaledX)
    const y0 = Math.floor(scaledY)
    const tx = this.smoothstep(0, 1, scaledX - x0)
    const ty = this.smoothstep(0, 1, scaledY - y0)
    const wrapX = (value: number): number => ((value % cellsX) + cellsX) % cellsX
    const wrapY = (value: number): number => ((value % cellsY) + cellsY) % cellsY
    const top = this.interpolate(this.hashNoise(wrapX(x0), wrapY(y0), seed), this.hashNoise(wrapX(x0 + 1), wrapY(y0), seed), tx)
    const bottom = this.interpolate(this.hashNoise(wrapX(x0), wrapY(y0 + 1), seed), this.hashNoise(wrapX(x0 + 1), wrapY(y0 + 1), seed), tx)
    return this.interpolate(top, bottom, ty)
  }

  private valueNoise2D(x: number, y: number, seed: number): number {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const tx = this.smoothstep(0, 1, x - x0)
    const ty = this.smoothstep(0, 1, y - y0)
    const top = this.interpolate(this.hashNoise(x0, y0, seed), this.hashNoise(x0 + 1, y0, seed), tx)
    const bottom = this.interpolate(this.hashNoise(x0, y0 + 1, seed), this.hashNoise(x0 + 1, y0 + 1, seed), tx)
    return this.interpolate(top, bottom, ty)
  }

  private hashNoise(x: number, y: number, seed: number): number {
    const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453
    return value - Math.floor(value)
  }

  private interpolate(start: number, end: number, alpha: number): number {
    return start + (end - start) * alpha
  }

  private smoothstep(minimum: number, maximum: number, value: number): number {
    const amount = Math.max(0, Math.min(1, (value - minimum) / (maximum - minimum)))
    return amount * amount * (3 - 2 * amount)
  }

  private createSkyDome(): void {
    const geometry = this.track(new SphereGeometry(780, 20, 12))
    const material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vSkyDirection;
        void main() {
          vSkyDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec3 vSkyDirection;
        void main() {
          float horizon = smoothstep(-0.2, 0.8, vSkyDirection.y);
          vec3 sky = mix(vec3(0.78, 0.86, 0.91), vec3(0.16, 0.49, 0.78), horizon);
          float haze = 1.0 - smoothstep(0.0, 0.24, abs(vSkyDirection.y));
          sky = mix(sky, vec3(0.87, 0.91, 0.92), haze * 0.38);
          gl_FragColor = vec4(sky, 1.0);
        }`,
    })
    this.materials.push(material)
    this.sky = new Mesh(geometry, material)
    this.sky.name = 'canyon-sky-dome'
    this.root.add(this.sky)
  }

  private updateCanyonScenery(progress: number, playerPosition: Vector3, elapsedTime: number): void {
    const spacing = GAME_CONFIG.environment.markerSpacing
    const startDistance = Math.floor(progress / spacing) * spacing - GAME_CONFIG.environment.canyonBehindChunks * spacing
    this.waterTime.value = elapsedTime
    this.sky?.position.copy(playerPosition)
    let recycledChunk = false

    while (this.canyonChunks.length > 0) {
      let rearChunk = this.canyonChunks[0]!
      let furthestDistance = rearChunk.distance
      for (const chunk of this.canyonChunks) {
        if (chunk.distance < rearChunk.distance) rearChunk = chunk
        if (chunk.distance > furthestDistance) furthestDistance = chunk.distance
      }
      if (rearChunk.distance >= startDistance) break
      rearChunk.distance = furthestDistance + spacing
      this.writeCanyonChunk(rearChunk, rearChunk.distance)
      recycledChunk = true
    }

    if (this.sunlight) {
      this.sunlight.position.copy(playerPosition).add(this.sunlightOffset)
      this.sunlight.target.position.copy(playerPosition)
      if (recycledChunk) this.sunlight.shadow.needsUpdate = true
    }

    this.cloudBanks.forEach((bank, index) => {
      const distance = progress + 110 + index * 58
      this.path.sample(distance, this.frame)
      bank.group.position.copy(this.frame.position)
        .addScaledVector(this.frame.right, bank.lateralOffset)
        .addScaledVector(this.frame.up, bank.height)
    })
  }

  private noise(seed: number): number {
    const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
    return value - Math.floor(value)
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
    const geometry = this.track(new TorusGeometry(GAME_CONFIG.environment.ringRadius, GAME_CONFIG.environment.ringTubeRadius, 14, 64))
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
      const offsetIndex = (index - 1) % GAME_CONFIG.environment.ringHorizontalOffsets.length
      ring.mesh.position.copy(this.frame.position)
        .addScaledVector(this.frame.right, GAME_CONFIG.environment.ringHorizontalOffsets[offsetIndex] ?? 0)
        .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + (GAME_CONFIG.environment.ringVerticalOffsets[offsetIndex] ?? 0))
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
