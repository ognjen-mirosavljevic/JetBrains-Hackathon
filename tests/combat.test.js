import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MeshBasicMaterial, PerspectiveCamera, Scene, SphereGeometry, Vector3 } from 'three'
import { CombatSystem } from '../src/combat/CombatSystem.ts'
import { Projectile } from '../src/combat/Projectile.ts'
import { StraightFlightPath } from '../src/world/FlightPath.ts'

function createProjectile(lifetime = 2) {
  const geometry = new SphereGeometry(0.2, 8, 6)
  const material = new MeshBasicMaterial({ color: 0x76f2ff })
  const projectile = new Projectile(
    geometry,
    material,
    'player',
    new Vector3(),
    new Vector3(0, 0, -1),
    100,
    1,
    lifetime,
  )

  return {
    projectile,
    dispose: () => {
      projectile.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}

test('projectile collision checks the full traveled segment', (context) => {
  const { projectile, dispose } = createProjectile()
  context.after(dispose)
  projectile.update(0.1)

  assert.equal(projectile.intersectsSphere(new Vector3(0, 0, -5), 0.5), true)
  assert.equal(projectile.intersectsSphere(new Vector3(3, 0, -5), 0.5), false)
})

test('projectile expires after its configured lifetime', (context) => {
  const { projectile, dispose } = createProjectile(0.1)
  context.after(dispose)
  projectile.update(0.11)

  assert.equal(projectile.expired, true)
})

test('enemies fire, damage the player, and emit their position when destroyed', (testContext) => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const createElement = () => {
    const classes = new Set()
    return {
      className: '',
      style: {},
      innerHTML: '',
      classList: {
        add: (...names) => names.forEach((name) => classes.add(name)),
        remove: (...names) => names.forEach((name) => classes.delete(name)),
        toggle: (name, force) => {
          const enabled = force ?? !classes.has(name)
          if (enabled) classes.add(name)
          else classes.delete(name)
          return enabled
        },
      },
      setAttribute() {},
      remove() {},
    }
  }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement } })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { addEventListener() {}, removeEventListener() {} },
  })

  const canvas = {
    parentElement: { append() {} },
    addEventListener() {},
    removeEventListener() {},
  }
  const scene = new Scene()
  const state = { score: 0, health: 100, lifecycle: 'playing', difficulty: 'easy', elapsedTime: 1.1 }
  const destroyedEvents = []
  const context = {
    scene,
    camera: new PerspectiveCamera(),
    playerWorldPosition: new Vector3(0, 2.75, 0),
    playerForwardDirection: new Vector3(0, 0, -1),
    currentFlightPath: new StraightFlightPath(),
    flightProgress: 0,
    state,
    events: { emit: (name, payload) => { if (name === 'enemy-destroyed') destroyedEvents.push(payload) } },
    awardScore() {},
    damagePlayer: (damage) => { state.health -= damage },
    consumeFuel() {},
    restoreFuel() {},
  }
  const combat = new CombatSystem(canvas)
  combat.initialize(context)
  testContext.after(() => {
    combat.dispose()
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument)
    else delete globalThis.document
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else delete globalThis.window
  })

  combat.update(0.016)
  context.flightProgress = 40
  context.playerWorldPosition.set(0, 2.75, -40)
  state.elapsedTime = 1.2
  combat.update(0.016)

  const enemyProjectile = scene.getObjectByName('enemy-projectile')
  assert.ok(enemyProjectile, 'enemy should fire as soon as the player is in attack range')
  assert.ok(enemyProjectile.scale.z > enemyProjectile.scale.x, 'enemy shot should be visible as a tracer')

  for (let frame = 0; frame < 30; frame += 1) {
    state.elapsedTime += 0.05
    combat.update(0.05)
  }

  assert.equal(state.health, 80)

  combat.spawnEnemy()
  const droppedEnemy = combat.enemies.at(-1)
  assert.ok(droppedEnemy)
  droppedEnemy.update(context.currentFlightPath, state.elapsedTime, 0, context.playerWorldPosition)
  const dropPosition = droppedEnemy.object.position.clone()
  combat.destroyEnemy(combat.enemies.length - 1)

  assert.equal(destroyedEvents.length, 1)
  assert.equal(destroyedEvents[0].position.equals(dropPosition), true)
  assert.equal(destroyedEvents[0].distance, droppedEnemy.distance)
})