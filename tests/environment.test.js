import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BoxGeometry, DataTexture, Scene, SphereGeometry, Sprite, TorusGeometry, Vector3 } from 'three'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { Player } from '../src/player/Player.ts'
import { Environment } from '../src/world/Environment.ts'
import { BranchingFlightPath, createFlightPathFrame } from '../src/world/FlightPath.ts'

function visibleRingDistances(scene) {
  const distances = []
  scene.traverse((object) => {
    if (object.isMesh && object.geometry instanceof TorusGeometry && object.visible) {
      distances.push(-object.position.z)
    }
  })
  return distances.sort((left, right) => left - right)
}

function withEnvironment(run) {
  const path = new BranchingFlightPath()
  const scene = new Scene()
  const environment = new Environment(scene, path)
  try {
    run({ path, scene, environment })
  } finally {
    environment.dispose()
  }
}

test('the first collectible ring is placed close to the start', () => {
  withEnvironment(({ scene, environment }) => {
    environment.update(0, new Vector3(0, GAME_CONFIG.flight.playerBaseHeight, 0), 0)
    const [firstRingDistance] = visibleRingDistances(scene)

    assert.ok(firstRingDistance > 0)
    assert.ok(firstRingDistance <= GAME_CONFIG.environment.ringSpacing / 2)
  })
})

test('a pending intersection previews each route bonus label and hides them after selection', () => {
  withEnvironment(({ path, scene, environment }) => {
    const aircraftPosition = new Vector3(0, GAME_CONFIG.flight.playerBaseHeight, 0)
    environment.update(0, aircraftPosition, 0)
    const fork = path.getUpcomingFork(0, GAME_CONFIG.environment.routeBonusLabelAheadDistance)
    assert.ok(fork)

    const labels = []
    scene.traverse((object) => {
      if (object instanceof Sprite && object.name.startsWith('route-bonus-label-') && object.visible) labels.push(object)
    })
    assert.equal(labels.length, 3)
    assert.deepEqual(labels.map((label) => label.userData.routeBonusId).sort(), ['code-completion', 'quick-fix', 'refactor'])
    assert.ok(labels.every((label) => label.userData.routeId === `fork-${fork.start}`))

    const selectionDistance = fork.start + 40
    path.steer(selectionDistance, 0)
    environment.update(selectionDistance, new Vector3(0, GAME_CONFIG.flight.playerBaseHeight, -selectionDistance), 1)
    assert.equal(labels.filter((label) => label.visible).length, 0)
  })
})

test('the next ring turns green only when the aircraft is aligned with its opening', () => {
  withEnvironment(({ scene, environment }) => {
    const alignedPosition = new Vector3(0, GAME_CONFIG.flight.playerBaseHeight, 0)
    const aligned = environment.update(0, alignedPosition, 0)
    let firstRing
    scene.traverse((object) => {
      if (
        object.isMesh
        && object.geometry instanceof TorusGeometry
        && object.visible
        && object.position.z === -GAME_CONFIG.environment.ringFirstDistance
      ) {
        firstRing = object
      }
    })

    assert.equal(aligned.onCourse, true)
    assert.equal(firstRing.material.color.getHex(), 0x50f28a)

    const offCourse = environment.update(0, new Vector3(5, GAME_CONFIG.flight.playerBaseHeight, 0), 0.1)
    assert.equal(offCourse.onCourse, false)
    assert.equal(firstRing.material.color.getHex(), 0xfaa739)
  })
})

test('straightening places the next four rings on the aircraft local line', () => {
  withEnvironment(({ scene, environment, path }) => {
    const frame = createFlightPathFrame()
    path.sample(0, frame)
    const aircraftPosition = frame.position.clone()
      .addScaledVector(frame.right, 4)
      .addScaledVector(frame.up, GAME_CONFIG.flight.playerBaseHeight + 1.5)
    environment.update(0, aircraftPosition, 0)

    assert.equal(
      environment.straightenUpcomingRings(GAME_CONFIG.powerUps.ringsToStraighten, 0, aircraftPosition),
      GAME_CONFIG.powerUps.ringsToStraighten,
    )
    environment.update(0, aircraftPosition, 0.1)

    const rings = []
    scene.traverse((object) => {
      if (
        object.isMesh
        && object.geometry instanceof TorusGeometry
        && object.name === 'collectible-ring'
        && Number.isFinite(object.userData.flightDistance)
      ) {
        rings.push(object)
      }
    })
    rings.sort((left, right) => left.userData.flightDistance - right.userData.flightDistance)

    assert.equal(rings.length >= 4, true)
    for (const ring of rings.slice(0, 4)) {
      path.sample(ring.userData.flightDistance, frame)
      const localOffset = ring.position.clone().sub(frame.position)
      assert.ok(Math.abs(localOffset.dot(frame.right) - 4) < 0.01, `Ring at ${ring.userData.flightDistance} has horizontal offset ${localOffset.dot(frame.right)}`)
      assert.ok(Math.abs(localOffset.dot(frame.up) - 1.5 - GAME_CONFIG.flight.playerBaseHeight) < 0.01)
    }
  })
})

test('enemy drops create collectible power-up pickups at their world position', () => {
  withEnvironment(({ path, environment }) => {
    const frame = createFlightPathFrame()
    const positionAt = (distance) => {
      path.sample(distance, frame)
      return frame.position.clone().addScaledVector(frame.up, GAME_CONFIG.flight.playerBaseHeight)
    }
    const pickupDistance = 100
    environment.update(90, positionAt(90), 0)
    environment.spawnPowerUp(positionAt(pickupDistance), pickupDistance)

    const beforePickup = environment.update(95, positionAt(95), 0.1)
    const atPickup = environment.update(pickupDistance, positionAt(pickupDistance), 0.2)

    assert.equal(beforePickup.collectedPowerUps.length, 0)
    assert.deepEqual(atPickup.collectedPowerUps.map(({ powerUpId }) => powerUpId), ['ring-refactor'])
  })
})

test('autopilot steering points toward the next ring in local flight coordinates', () => {
  withEnvironment(({ path, environment }) => {
    const frame = createFlightPathFrame()
    path.sample(0, frame)
    const startPosition = frame.position.clone().addScaledVector(frame.up, GAME_CONFIG.flight.playerBaseHeight)
    environment.update(0, startPosition, 0)

    path.sample(GAME_CONFIG.environment.ringFirstDistance, frame)
    const firstRingPosition = frame.position.clone().addScaledVector(frame.up, GAME_CONFIG.flight.playerBaseHeight)
    environment.update(GAME_CONFIG.environment.ringFirstDistance, firstRingPosition, 0.5)
    const movement = environment.getAutopilotMovement(GAME_CONFIG.environment.ringFirstDistance, firstRingPosition)

    assert.ok(movement.x < 0, 'next ring is left of the aircraft')
    assert.ok(movement.y > 0, 'next ring is above the aircraft')
  })
})

test('autopilot guides the aircraft through multiple rings during its four-second steering window', () => {
  withEnvironment(({ path, environment }) => {
    const player = new Player()
    try {
      let progress = 0
      let elapsedTime = 0
      let ringsPassed = 0
      const deltaTime = 0.05
      environment.update(progress, player.worldPosition, elapsedTime)

      while (elapsedTime < GAME_CONFIG.powerUps.autopilotSteeringSeconds) {
        elapsedTime += deltaTime
        progress += GAME_CONFIG.flight.forwardSpeed * deltaTime
        const movement = environment.getAutopilotMovement(progress, player.worldPosition)
        player.update(path, progress, movement, deltaTime)
        ringsPassed += environment.update(progress, player.worldPosition, elapsedTime).points
      }

      assert.ok(ringsPassed >= 2, `Autopilot passed ${ringsPassed} rings in ${elapsedTime.toFixed(2)} seconds`)
    } finally {
      player.dispose()
    }
  })
})

test('collected power-up pickup retains its selected type', () => {
  withEnvironment(({ path, environment }) => {
    const frame = createFlightPathFrame()
    const positionAt = (distance) => {
      path.sample(distance, frame)
      return frame.position.clone().addScaledVector(frame.up, GAME_CONFIG.flight.playerBaseHeight)
    }
    environment.update(90, positionAt(90), 0)
    environment.spawnPowerUp(positionAt(100), 100, 'autopilot')

    const collected = environment.update(100, positionAt(100), 0.2)
    assert.deepEqual(collected.collectedPowerUps.map(({ powerUpId }) => powerUpId), ['autopilot'])
  })
})

test('random power-up spawns use the active route and reachable randomized offsets', () => {
  withEnvironment(({ path, scene, environment }) => {
    const randomValues = [0.5, 0.75, 0.25]
    environment.spawnRandomPowerUp('breakpoint', 100, () => randomValues.shift() ?? 0.5)

    let pickup
    scene.traverse((object) => {
      if (object.isMesh && object.name === 'power-up-pickup' && object.visible) pickup = object
    })

    assert.ok(pickup)
    const expectedDistance = 100 + (GAME_CONFIG.environment.powerUpSpawnAheadMin + GAME_CONFIG.environment.powerUpSpawnAheadMax) / 2
    assert.equal(pickup.userData.flightDistance, expectedDistance)
    const frame = createFlightPathFrame()
    path.sample(expectedDistance, frame)
    const offset = pickup.position.clone().sub(frame.position)
    assert.ok(Math.abs(offset.dot(frame.right) - GAME_CONFIG.environment.powerUpSpawnHorizontalLimit / 2) < 0.01)
    assert.ok(Math.abs(offset.dot(frame.up) - GAME_CONFIG.flight.playerBaseHeight) < 0.01)
  })
})

test('power-up pickups use a textured question-mark item box', () => {
  withEnvironment(({ scene, environment }) => {
    environment.spawnPowerUp(new Vector3(0, 10, -100), 100)
    let pickup
    scene.traverse((object) => {
      if (object.isMesh && object.name === 'power-up-pickup') pickup = object
    })

    assert.ok(pickup)
    assert.ok(pickup.geometry instanceof BoxGeometry)
    assert.ok(pickup.material.map instanceof DataTexture)
  })
})

test('Breakpoint pickups are glowing red spheres instead of question-mark boxes', () => {
  withEnvironment(({ scene, environment }) => {
    environment.spawnPowerUp(new Vector3(0, 10, -100), 100, 'breakpoint')
    let pickup
    scene.traverse((object) => {
      if (object.isMesh && object.name === 'power-up-pickup' && object.visible) pickup = object
    })

    assert.ok(pickup)
    assert.ok(pickup.geometry instanceof SphereGeometry)
    assert.equal(pickup.material.color.getHex(), 0xff2020)
    assert.ok(pickup.material.emissiveIntensity > 0)
    assert.equal(pickup.material.map, null)
  })
})

test('clearing Breakpoint pickups hides only uncollected Breakpoint spheres', () => {
  withEnvironment(({ scene, environment }) => {
    environment.spawnPowerUp(new Vector3(0, 10, -100), 100, 'breakpoint')
    environment.spawnPowerUp(new Vector3(0, 10, -120), 120, 'ring-refactor')

    environment.clearPowerUps('breakpoint')

    const pickups = []
    scene.traverse((object) => {
      if (object.isMesh && object.name === 'power-up-pickup') pickups.push(object)
    })
    assert.equal(pickups.filter((pickup) => pickup.visible).length, 1)
    assert.ok(pickups.find((pickup) => pickup.visible).geometry instanceof BoxGeometry)
    assert.ok(pickups.some((pickup) => !pickup.visible && pickup.geometry instanceof SphereGeometry))
  })
})

test('collectible rings remain visible while the aircraft is choosing a passage', () => {
  withEnvironment(({ path, scene, environment }) => {
    const fork = path.forkAt(300)
    assert.ok(fork)
    const frame = createFlightPathFrame()
    path.sample(0, frame)
    environment.update(0, frame.position.clone().addScaledVector(frame.up, GAME_CONFIG.flight.playerBaseHeight), 0)
    const ringsDuringChoice = visibleRingDistances(scene).filter((distance) => distance >= fork.start + 40 && distance < fork.end)

    assert.equal(fork.branch, null)
    assert.ok(ringsDuringChoice.length > 0, 'rings in the physical passages should not be hidden during route choice')
  })
})

for (const { direction, offset } of [
  { direction: 'left', offset: -18 },
  { direction: 'middle', offset: 0 },
  { direction: 'right', offset: 18 },
]) {
  test(`a selected ${direction} passage has a collectible ring soon after route selection`, () => {
    withEnvironment(({ path, scene, environment }) => {
      const fork = path.forkAt(200)
      assert.ok(fork)
      environment.update(0, new Vector3(0, GAME_CONFIG.flight.playerBaseHeight, 0), 0)

      const routeProgress = fork.start + 40
      path.steer(routeProgress, offset)
      environment.update(routeProgress, new Vector3(0, GAME_CONFIG.flight.playerBaseHeight, -routeProgress), 1)

      const firstRingInFork = visibleRingDistances(scene).find((distance) => distance >= routeProgress && distance <= fork.end)
      assert.ok(firstRingInFork !== undefined)
      assert.ok(firstRingInFork - routeProgress <= GAME_CONFIG.environment.ringSpacing)
    })
  })
}