import { BoxGeometry, BufferGeometry, DataTexture, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, RGBAFormat, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, UnsignedByteType, Vector2, Vector3 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { getRouteBonusDefinition, type RouteBonusDefinition } from '../gameplay/RouteBonus.ts'
import type { PowerUpId } from '../gameplay/PowerUpInventory.ts'
import type { RouteBonusId, RoutePosition } from '../shared/RouteBonus.ts'
import { CanyonScenery } from './CanyonScenery.ts'
import { BranchingFlightPath, createFlightPathFrame, forkSpread, type FlightPath } from './FlightPath.ts'

const HORIZONTAL_OFFSETS = [0, -7, 4, 10, -3, -10, 2, 8]
const VERTICAL_OFFSETS = [0, 2.4, -2.5, 4.2, 1.2, -2.5, 4.4, 0.5]
const RING_CLEARANCE = GAME_CONFIG.environment.ringRadius
const PREVIEW_PICKUP_LOOKAHEAD = 88
const PREVIEW_STEERING_GAIN = 0.48
const QUESTION_MARK = ['00100', '00000', '00100', '00010', '00001', '10001', '01110']
const ROUTE_BONUS_POSITIONS: Record<RoutePosition, number> = { left: -1, middle: 0, right: 1 }
const ROUTE_BONUS_FONT: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
}

function createRouteBonusLabelTexture(definition: RouteBonusDefinition): DataTexture {
  const width = 512
  const height = 96
  const scale = 5
  const pixels = new Uint8Array(width * height * 4)
  const red = (definition.color >> 16) & 0xff
  const green = (definition.color >> 8) & 0xff
  const blue = definition.color & 0xff
  const setPixel = (x: number, y: number, color: readonly [number, number, number, number]): void => {
    if (x < 0 || x >= width || y < 0 || y >= height) return
    const offset = (y * width + x) * 4
    pixels[offset] = color[0]
    pixels[offset + 1] = color[1]
    pixels[offset + 2] = color[2]
    pixels[offset + 3] = color[3]
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const border = x < 3 || x >= width - 3 || y < 3 || y >= height - 3
      const stripe = y >= 3 && y < 8
      setPixel(x, y, border || stripe
        ? [red, green, blue, 245]
        : [6, 18, 26, 225])
    }
  }

  for (const [lineIndex, line] of [definition.entranceLabel, definition.entranceEffect].entries()) {
    const top = 10 + lineIndex * 42
    let left = 12
    for (const character of line) {
      const glyph = ROUTE_BONUS_FONT[character]
      if (glyph) {
        for (let row = 0; row < glyph.length; row += 1) {
          for (let column = 0; column < glyph[row]!.length; column += 1) {
            if (glyph[row]![column] !== '1') continue
            for (let y = 0; y < scale; y += 1) {
              for (let x = 0; x < scale; x += 1) {
                setPixel(left + column * scale + x, top + row * scale + y, [255, 255, 244, 255])
              }
            }
          }
        }
      }
      left += scale * 6
    }
  }

  const texture = new DataTexture(pixels, width, height, RGBAFormat, UnsignedByteType)
  texture.colorSpace = SRGBColorSpace
  texture.flipY = true
  texture.needsUpdate = true
  return texture
}

const createPowerUpTexture = (): DataTexture => {
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  const glyphScale = 14
  const glyphLeft = (size - 5 * glyphScale) / 2
  const glyphTop = (size - QUESTION_MARK.length * glyphScale) / 2

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let red = 255
      let green = 181 + Math.round(46 * (1 - y / size))
      let blue = 12 + Math.round(19 * y / size)
      if (x < 5 || x >= size - 5 || y < 5 || y >= size - 5) {
        red = 166
        green = 75
        blue = 5
      } else if (x < 9 || x >= size - 9 || y < 9 || y >= size - 9) {
        red = 255
        green = 239
        blue = 150
      }

      const column = Math.floor((x - glyphLeft) / glyphScale)
      const row = Math.floor((y - glyphTop) / glyphScale)
      let isGlyph = false
      let isOutline = false
      for (let rowOffset = -1; rowOffset <= 1; rowOffset += 1) {
        for (let columnOffset = -1; columnOffset <= 1; columnOffset += 1) {
          const neighborRow = row + rowOffset
          const neighborColumn = column + columnOffset
          if (QUESTION_MARK[neighborRow]?.[neighborColumn] !== '1') continue
          if (rowOffset === 0 && columnOffset === 0) isGlyph = true
          else isOutline = true
        }
      }
      if (isOutline) {
        red = 142
        green = 58
        blue = 8
      }
      if (isGlyph) {
        red = 255
        green = 255
        blue = 239
      }

      const offset = (y * size + x) * 4
      pixels[offset] = red
      pixels[offset + 1] = green
      pixels[offset + 2] = blue
      pixels[offset + 3] = 255
    }
  }

  const texture = new DataTexture(pixels, size, size, RGBAFormat, UnsignedByteType)
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

interface BonusRing {
  readonly mesh: Mesh<TorusGeometry, MeshStandardMaterial>
  distance: number
  index: number
  passed: boolean
  passedAt: number
  easyOffset: { horizontal: number; vertical: number } | null
}

interface PowerUpPickup {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>
  active: boolean
  distance: number
  sequence: number
  powerUpId: PowerUpId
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
  private readonly powerUpSegment = new Vector3()
  private readonly powerUpNearest = new Vector3()
  private readonly autopilotMovement = new Vector2()
  private readonly ringGeometry = new TorusGeometry(GAME_CONFIG.environment.ringRadius, 0.19, 12, 52)
  private readonly powerUpGeometry = new BoxGeometry(2.4, 2.4, 2.4)
  private readonly breakpointGeometry = new SphereGeometry(1.2, 20, 16)
  private readonly powerUpTexture = createPowerUpTexture()
  private readonly powerUpMaterial = new MeshStandardMaterial({
    color: 0xffffff, map: this.powerUpTexture, emissive: 0x754000, emissiveIntensity: 0.3, roughness: 0.3, metalness: 0.04,
  })
  private readonly breakpointMaterial = new MeshStandardMaterial({
    color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 1.4, roughness: 0.24, metalness: 0.04,
  })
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
  private readonly powerUpPickups: PowerUpPickup[] = []
  private readonly routeBonusLabels = new Map<RouteBonusId, Sprite>()
  private readonly routeBonusLabelMaterials = new Map<RouteBonusId, SpriteMaterial>()
  private readonly routeBonusLabelTextures = new Map<RouteBonusId, DataTexture>()
  private nextRingDistance: number = GAME_CONFIG.environment.ringFirstDistance
  private nextRingIndex = 0
  private nextPowerUpSequence = 0
  private hasPreviousPosition = false

  constructor(scene: Scene, path: FlightPath, canyonRowsPerChunk?: number) {
    this.path = path
    this.root.name = 'flight-environment'
    scene.add(this.root)
    this.scenery = new CanyonScenery(scene, this.root, path, canyonRowsPerChunk)
    for (const bonusId of Object.keys(GAME_CONFIG.routeBonuses) as RouteBonusId[]) {
      const definition = getRouteBonusDefinition(bonusId)
      if (!definition) continue
      const texture = createRouteBonusLabelTexture(definition)
      this.routeBonusLabelTextures.set(bonusId, texture)
      const material = new SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
      const sprite = new Sprite(material)
      sprite.name = `route-bonus-label-${bonusId}`
      sprite.userData.routeBonusId = bonusId
      sprite.visible = false
      sprite.renderOrder = 2
      sprite.scale.set(30, 5.625, 1)
      this.routeBonusLabels.set(bonusId, sprite)
      this.routeBonusLabelMaterials.set(bonusId, material)
      this.root.add(sprite)
    }
    for (let index = 0; index < GAME_CONFIG.environment.ringAheadCount; index += 1) {
      const mesh = new Mesh(this.ringGeometry, this.ringMaterial)
      mesh.name = 'collectible-ring'
      mesh.visible = false
      this.rings.push({ mesh, distance: 0, index: 0, passed: false, passedAt: 0, easyOffset: null })
      this.root.add(mesh)
    }
  }

  setPath(path: FlightPath): void {
    this.path = path
    this.scenery.setPath(path)
    this.hasPreviousPosition = false
    this.routeBonusLabels.forEach((label) => { label.visible = false })
  }

  spawnPowerUp(position: Vector3, distance: number, powerUpId: PowerUpId = 'ring-refactor'): void {
    let pickup = this.powerUpPickups.find((candidate) => !candidate.active)
    if (!pickup && this.powerUpPickups.length < GAME_CONFIG.environment.powerUpPoolSize) {
      const mesh = new Mesh<BufferGeometry, MeshStandardMaterial>(this.powerUpGeometry, this.powerUpMaterial)
      mesh.name = 'power-up-pickup'
      this.root.add(mesh)
      pickup = { mesh, active: false, distance: 0, sequence: 0, powerUpId }
      this.powerUpPickups.push(pickup)
    }
    pickup ??= this.powerUpPickups.reduce((oldest, candidate) => candidate.sequence < oldest.sequence ? candidate : oldest)
    pickup.active = true
    pickup.distance = distance
    pickup.sequence = this.nextPowerUpSequence++
    pickup.powerUpId = powerUpId
    pickup.mesh.geometry = powerUpId === 'breakpoint' ? this.breakpointGeometry : this.powerUpGeometry
    pickup.mesh.material = powerUpId === 'breakpoint' ? this.breakpointMaterial : this.powerUpMaterial
    pickup.mesh.position.copy(position)
    pickup.mesh.rotation.set(0, 0, 0)
    pickup.mesh.userData.flightDistance = distance
    pickup.mesh.visible = true
  }

  clearPowerUps(powerUpId: PowerUpId): void {
    for (const pickup of this.powerUpPickups) {
      if (!pickup.active || pickup.powerUpId !== powerUpId) continue
      pickup.active = false
      pickup.mesh.visible = false
    }
  }

  spawnRandomPowerUp(powerUpId: PowerUpId, progress: number, random: () => number = Math.random): void {
    const settings = GAME_CONFIG.environment
    const randomValue = (): number => MathUtils.clamp(random(), 0, 1)
    const distance = progress + settings.powerUpSpawnAheadMin
      + randomValue() * (settings.powerUpSpawnAheadMax - settings.powerUpSpawnAheadMin)
    this.path.sample(distance, this.frame)
    const horizontal = (randomValue() * 2 - 1) * settings.powerUpSpawnHorizontalLimit
    const vertical = settings.powerUpSpawnVerticalMin
      + randomValue() * (settings.powerUpSpawnVerticalMax - settings.powerUpSpawnVerticalMin)
    this.crossing.copy(this.frame.position)
      .addScaledVector(this.frame.right, horizontal)
      .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + vertical)
    this.spawnPowerUp(this.crossing, distance, powerUpId)
  }

  update(progress: number, playerPosition: Vector3, elapsedTime: number): {
    points: number
    onCourse: boolean
    collectedRings: { ringId: string; position: Vector3 }[]
    collectedPowerUps: { powerUpId: string; position: Vector3 }[]
  } {
    this.scenery.update(progress, playerPosition, elapsedTime)
    this.updateRouteBonusLabels(progress)
    const canyon = this.path instanceof BranchingFlightPath ? this.path : null
    const { ringSpacing } = GAME_CONFIG.environment
    this.path.sample(progress, this.playerFrame)
    this.crossing.copy(playerPosition).sub(this.playerFrame.position)
    const playerHorizontal = this.crossing.dot(this.playerFrame.right)
    const playerVertical = this.crossing.dot(this.playerFrame.up) - GAME_CONFIG.flight.playerBaseHeight
    let points = 0
    const collectedRings: { ringId: string; position: Vector3 }[] = []
    const collectedPowerUps: { powerUpId: string; position: Vector3 }[] = []

    for (const pickup of this.powerUpPickups) {
      if (!pickup.active) continue
      if (progress - pickup.distance > ringSpacing) {
        pickup.active = false
        pickup.mesh.visible = false
        continue
      }

      pickup.mesh.rotation.y = elapsedTime * 0.9
      pickup.mesh.rotation.x = Math.sin(elapsedTime * 1.3) * 0.06
      if (this.hasPreviousPosition && this.crossedPowerUp(pickup, playerPosition)) {
        collectedPowerUps.push({ powerUpId: pickup.powerUpId, position: pickup.mesh.position.clone() })
        pickup.active = false
        pickup.mesh.visible = false
      }
    }

    for (const ring of this.rings) {
      if (ring.distance === 0 || progress - ring.distance > ringSpacing * 0.55) {
        ring.distance = this.findNextRingDistance(canyon)
        ring.index = this.nextRingIndex
        this.nextRingIndex += 1
        this.nextRingDistance = ring.distance + ringSpacing
        ring.passed = false
        ring.passedAt = 0
        ring.easyOffset = null
        ring.mesh.material = this.ringMaterial
      }

      ring.mesh.visible = (!ring.passed || elapsedTime - ring.passedAt < 0.35)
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
      const offset = ring.index % HORIZONTAL_OFFSETS.length
      const horizontalDistance = playerHorizontal - (ring.easyOffset?.horizontal ?? HORIZONTAL_OFFSETS[offset]!)
      const verticalDistance = playerVertical - (ring.easyOffset?.vertical ?? VERTICAL_OFFSETS[offset]!)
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
    return { points, onCourse, collectedRings, collectedPowerUps }
  }

  straightenUpcomingRings(count: number, progress: number, playerPosition: Vector3): number {
    const safeCount = Math.max(0, Math.floor(count))
    if (safeCount === 0) return 0

    this.path.sample(progress, this.playerFrame)
    this.crossing.copy(playerPosition).sub(this.playerFrame.position)
    const horizontal = this.crossing.dot(this.playerFrame.right)
    const vertical = this.crossing.dot(this.playerFrame.up) - GAME_CONFIG.flight.playerBaseHeight
    const upcoming = this.rings
      .filter((ring) => ring.distance > progress && !ring.passed)
      .sort((left, right) => left.distance - right.distance)
      .slice(0, safeCount)

    for (const ring of upcoming) {
      ring.easyOffset = { horizontal, vertical }
      this.placeRing(ring)
    }
    return upcoming.length
  }

  getAutopilotMovement(progress: number, playerPosition: Vector3): Vector2 {
    this.path.sample(progress, this.playerFrame)
    this.crossing.copy(playerPosition).sub(this.playerFrame.position)
    const playerHorizontal = this.crossing.dot(this.playerFrame.right)
    const playerVertical = this.crossing.dot(this.playerFrame.up) - GAME_CONFIG.flight.playerBaseHeight
    const targetRing = this.findUpcomingRing(progress)
    if (!targetRing) return this.autopilotMovement.set(0, 0)

    this.path.sample(targetRing.distance, this.frame)
    this.crossing.copy(targetRing.mesh.position).sub(this.frame.position)
    const targetHorizontal = this.crossing.dot(this.frame.right)
    const targetVertical = this.crossing.dot(this.frame.up) - GAME_CONFIG.flight.playerBaseHeight
    const gain = GAME_CONFIG.powerUps.autopilotSteeringGain
    return this.autopilotMovement.set(
      MathUtils.clamp((targetHorizontal - playerHorizontal) * gain, -1, 1),
      MathUtils.clamp((targetVertical - playerVertical) * gain, -1, 1),
    )
  }

  getPreviewMovement(progress: number, position: Vector3, speed: number, fuel: number): Vector2 {
    if (!(this.path instanceof BranchingFlightPath)) return this.getAutopilotMovement(progress, position)

    const ring = this.findUpcomingRing(progress)
    let target = ring?.mesh.position
    let targetDistance = target ? Math.max(progress, -target.z) : progress + PREVIEW_PICKUP_LOOKAHEAD
    this.path.sample(progress, this.playerFrame)
    const offset = position.x - this.playerFrame.position.x
    const { playerBaseHeight, horizontalMovementLimit, minimumVerticalMovementOffset, maximumVerticalMovementOffset } = GAME_CONFIG.flight
    const lateralSpeed = GAME_CONFIG.player.movementSpeed * speed / GAME_CONFIG.flight.forwardSpeed

    // Catch a reachable pickup on the way to the next ring, or conserve fuel when running low.
    if (fuel > 25) {
      for (const pickup of this.powerUpPickups) {
        if (!pickup.active) continue
        const pickupPosition = pickup.mesh.position
        const distance = -pickupPosition.z
        if (distance < progress || distance >= targetDistance || distance - progress > PREVIEW_PICKUP_LOOKAHEAD) continue

        this.path.sample(distance, this.frame)
        const pickupOffset = pickupPosition.x - this.frame.position.x
        const pickupHeight = pickupPosition.y - playerBaseHeight
        if (Math.abs(pickupOffset) > horizontalMovementLimit
          || pickupHeight < minimumVerticalMovementOffset || pickupHeight > maximumVerticalMovementOffset) continue
        const time = (distance - progress) / Math.max(speed, 1)
        const reach = lateralSpeed * Math.max(0, time - 0.10) + GAME_CONFIG.environment.powerUpPickupRadius * 0.65
        if (Math.hypot(pickupOffset - offset, pickupPosition.y - position.y) > reach) continue
        target = pickupPosition
        targetDistance = distance
      }
    }

    this.path.sample(target ? targetDistance : progress, this.frame)
    const targetOffset = target ? target.x - this.frame.position.x : 0
    return this.autopilotMovement.set(
      (targetOffset - offset) * PREVIEW_STEERING_GAIN,
      ((target?.y ?? playerBaseHeight) - position.y) * PREVIEW_STEERING_GAIN,
    ).clampLength(0, 1)
  }

  private findUpcomingRing(progress: number): BonusRing | undefined {
    let target: BonusRing | undefined
    for (const ring of this.rings) {
      if (!ring.mesh.visible || ring.passed || ring.distance < progress) continue
      if (!target || ring.distance < target.distance) target = ring
    }
    return target
  }

  reset(): void {
    this.scenery.reset()
    this.nextRingDistance = GAME_CONFIG.environment.ringFirstDistance
    this.nextRingIndex = 0
    this.nextPowerUpSequence = 0
    this.hasPreviousPosition = false
    this.routeBonusLabels.forEach((label) => { label.visible = false })
    for (const pickup of this.powerUpPickups) {
      pickup.active = false
      pickup.mesh.visible = false
    }
    for (const ring of this.rings) {
      ring.distance = 0
      ring.easyOffset = null
      ring.mesh.visible = false
    }
  }

  dispose(): void {
    this.scenery.dispose()
    this.root.removeFromParent()
    this.ringGeometry.dispose()
    this.powerUpGeometry.dispose()
    this.breakpointGeometry.dispose()
    this.powerUpTexture.dispose()
    this.routeBonusLabelMaterials.forEach((material) => material.dispose())
    this.routeBonusLabelTextures.forEach((texture) => texture.dispose())
    this.powerUpMaterial.dispose()
    this.breakpointMaterial.dispose()
    this.ringMaterial.dispose()
    this.onCourseMaterial.dispose()
    this.passedMaterial.dispose()
  }

  private updateRouteBonusLabels(progress: number): void {
    this.routeBonusLabels.forEach((label) => { label.visible = false })
    if (!(this.path instanceof BranchingFlightPath)) return

    const fork = this.path.getUpcomingFork(progress, GAME_CONFIG.environment.routeBonusLabelAheadDistance)
    if (!fork) return

    const labelDistance = fork.start + GAME_CONFIG.environment.routeBonusLabelEntranceOffset
    this.path.sampleCenterline(labelDistance, this.frame)
    const spread = forkSpread(fork, labelDistance)
    for (const [position, direction] of Object.entries(ROUTE_BONUS_POSITIONS) as [RoutePosition, number][]) {
      const bonusId = fork.bonuses[position]
      const label = this.routeBonusLabels.get(bonusId)
      if (!label) continue
      label.position.copy(this.frame.position)
        .addScaledVector(this.frame.right, direction * spread)
        .addScaledVector(this.frame.up, GAME_CONFIG.environment.routeBonusLabelHeight)
      label.userData.routeId = `fork-${fork.start}`
      label.visible = true
    }
  }

  private placeRing(ring: BonusRing): void {
    this.path.sample(ring.distance, this.frame)
    ring.mesh.userData.flightDistance = ring.distance
    const offset = ring.index % HORIZONTAL_OFFSETS.length
    const horizontal = ring.easyOffset?.horizontal ?? HORIZONTAL_OFFSETS[offset]!
    const vertical = ring.easyOffset?.vertical ?? VERTICAL_OFFSETS[offset]!
    ring.mesh.position.copy(this.frame.position)
      .addScaledVector(this.frame.right, horizontal)
      .addScaledVector(this.frame.up, GAME_CONFIG.flight.playerBaseHeight + vertical)
    this.backward.copy(this.frame.tangent).negate()
    this.ringMatrix.makeBasis(this.frame.right, this.frame.up, this.backward)
    ring.mesh.quaternion.setFromRotationMatrix(this.ringMatrix)
  }

  private findNextRingDistance(canyon: BranchingFlightPath | null): number {
    const { ringSpacing, ringForkEntryOffset, ringForkExitOffset, ringForkMinimumSpread } = GAME_CONFIG.environment
    let distance = this.nextRingDistance

    while (true) {
      const fork = canyon?.forkAt(distance)
      if (!fork) return distance

      if (forkSpread(fork, distance) >= ringForkMinimumSpread) return distance

      if (distance < fork.start + ringForkEntryOffset) {
        const entryDistance = fork.start + ringForkEntryOffset
        if (forkSpread(fork, entryDistance) >= ringForkMinimumSpread) return entryDistance
      }

      if (distance > fork.end - ringForkExitOffset) return fork.end + ringForkExitOffset

      distance += ringSpacing
    }
  }

  private crossedRing(ring: BonusRing, position: Vector3): boolean {
    this.path.sample(ring.distance, this.frame)
    const before = this.crossing.copy(this.previousPosition).sub(ring.mesh.position).dot(this.frame.tangent)
    const after = this.crossing.copy(position).sub(ring.mesh.position).dot(this.frame.tangent)
    if (before > 0 || after < 0 || after <= before) return false

    this.crossing.copy(this.previousPosition).lerp(position, -before / (after - before)).sub(ring.mesh.position)
    return this.crossing.lengthSq() <= RING_CLEARANCE * RING_CLEARANCE
  }

  private crossedPowerUp(pickup: PowerUpPickup, position: Vector3): boolean {
    this.powerUpSegment.subVectors(position, this.previousPosition)
    const segmentLengthSquared = this.powerUpSegment.lengthSq()
    if (segmentLengthSquared === 0) return false

    const segmentPosition = this.crossing.subVectors(pickup.mesh.position, this.previousPosition)
    const nearestPointRatio = Math.max(0, Math.min(1, segmentPosition.dot(this.powerUpSegment) / segmentLengthSquared))
    this.powerUpNearest.copy(this.previousPosition).addScaledVector(this.powerUpSegment, nearestPointRatio)
    this.crossing.subVectors(this.powerUpNearest, pickup.mesh.position)
    const radius = GAME_CONFIG.environment.powerUpPickupRadius
    return this.crossing.lengthSq() <= radius * radius
  }
}
