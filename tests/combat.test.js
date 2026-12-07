import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MeshBasicMaterial, PerspectiveCamera, Scene, SphereGeometry, Vector3 } from 'three'
import { CombatSystem } from '../src/combat/CombatSystem.ts'
import { Projectile } from '../src/combat/Projectile.ts'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { Game } from '../src/core/Game.ts'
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

    assert.equal(projectile.intersectsSphere(new Vector3(0, 0, -10), 0.5), true)
    assert.equal(projectile.intersectsSphere(new Vector3(0, 0, -12), 0.5), false)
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
    const createdElements = []
    const createElement = () => {
        const classes = new Set()
        const element = {
            className: '',
            style: {},
            innerHTML: '',
            textContent: '',
            hidden: false,
            classList: {
                add: (...names) => names.forEach((name) => classes.add(name)),
                remove: (...names) => names.forEach((name) => classes.delete(name)),
                contains: (name) => classes.has(name),
                toggle: (name, force) => {
                    const enabled = force ?? !classes.has(name)
                    if (enabled) classes.add(name)
                    else classes.delete(name)
                    return enabled
                },
            },
            setAttribute() { },
            remove() { },
        }
        createdElements.push(element)
        return element
    }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement } })
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { addEventListener() { }, removeEventListener() { } },
    })

    const canvas = {
        parentElement: { append() { } },
        addEventListener() { },
        removeEventListener() { },
    }
    const scene = new Scene()
    const state = { score: 0, health: 100, lifecycle: 'playing', difficulty: 'easy', elapsedTime: 1.1 }
    const destroyedEvents = []
    let autopilotImmunityRemaining = 0
    let enemiesFrozen = false
    const context = {
        scene,
        camera: new PerspectiveCamera(),
        playerWorldPosition: new Vector3(0, 2.75, 0),
        playerForwardDirection: new Vector3(0, 0, -1),
        currentFlightPath: new StraightFlightPath(),
        flightProgress: 0,
        state,
        events: { emit: (name, payload) => { if (name === 'enemy-destroyed') destroyedEvents.push(payload) } },
        areEnemiesFrozen: () => enemiesFrozen,
        awardScore() { },
        isPlayerDamageImmune: () => autopilotImmunityRemaining > 0,
        damagePlayer: (damage) => { state.health -= damage },
        consumeFuel() { },
        restoreFuel() { },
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
    assert.equal(scene.children.filter((object) => object.name.startsWith('enemy-')).length, 4,
        'the opening spawn should create a wave of four enemies')
    assert.equal(combat.enemies[0].health, 1, 'the current easy difficulty gives enemies one hit point')
    for (const appearance of [
        { elapsedTime: 9.9, health: 1, color: 0x4caf50, roll: 0 },
        { elapsedTime: 10, health: 2, color: 0xffc107, roll: 0.1 },
        { elapsedTime: 10, health: 1, color: 0x4caf50, roll: 0.9 },
        { elapsedTime: 19.9, health: 2, color: 0xffc107, roll: 0.1 },
        { elapsedTime: 20, health: 3, color: 0xf44336, roll: 0.1 },
        { elapsedTime: 20, health: 2, color: 0xffc107, roll: 0.3 },
        { elapsedTime: 20, health: 1, color: 0x4caf50, roll: 0.9 },
    ]) {
        state.elapsedTime = appearance.elapsedTime
        const originalRandom = Math.random
        Math.random = () => appearance.roll
        try {
            combat.spawnEnemy()
        } finally {
            Math.random = originalRandom
        }
        const enemy = combat.enemies.at(-1)
        assert.equal(enemy.maxHealth, appearance.health, `enemy spawned at ${appearance.elapsedTime}s should have ${appearance.health} HP`)
        assert.equal(enemy.object.children[0].material.color.getHex(), appearance.color,
            `${appearance.health} HP enemies should use their configured health color`)
        combat.enemies.pop()
        enemy.dispose()
    }
    state.elapsedTime = 1.1
    const playerProgress = GAME_CONFIG.combat.enemySpawnDistance - GAME_CONFIG.combat.enemyAttackRange + 5
    context.flightProgress = playerProgress
    context.playerWorldPosition.set(0, 2.75, -playerProgress)
    state.elapsedTime = 1.2
    combat.update(0.016)

    assert.equal(scene.getObjectByName('enemy-projectile'), undefined,
        'enemies should give the player time to react before their first shot')
    const firstAttackDelayFrames = Math.ceil(GAME_CONFIG.combat.enemyFirstAttackDelay / 0.05) + 1
    for (let frame = 0; frame < firstAttackDelayFrames; frame += 1) {
        state.elapsedTime += 0.05
        combat.update(0.05)
    }

    const enemyProjectile = scene.getObjectByName('enemy-projectile')
    assert.ok(enemyProjectile, 'enemy should fire after the initial attack delay')
    assert.ok(enemyProjectile.scale.z > enemyProjectile.scale.x, 'enemy shot should be visible as a tracer')

    for (let frame = 0; frame < 30; frame += 1) {
        state.elapsedTime += 0.05
        combat.update(0.05)
    }

    assert.equal(state.health, 80)

    autopilotImmunityRemaining = 0.5
    const immunityProjectileGeometry = new SphereGeometry(0.2, 8, 6)
    const immunityProjectileMaterial = new MeshBasicMaterial({ color: 0xff5b50 })
    testContext.after(() => {
        immunityProjectileGeometry.dispose()
        immunityProjectileMaterial.dispose()
    })
    const immunityProjectile = new Projectile(
        immunityProjectileGeometry,
        immunityProjectileMaterial,
        'enemy',
        context.playerWorldPosition.clone().add(new Vector3(0, 0, 1)),
        new Vector3(0, 0, -1),
        100,
        20,
        1,
    )
    combat.projectiles.push(immunityProjectile)
    scene.add(immunityProjectile.mesh)
    combat.update(0.02)
    assert.equal(state.health, 80, 'enemy projectiles should not damage the player during autopilot immunity')

    autopilotImmunityRemaining = 0
    const expiredShieldProjectile = new Projectile(
        immunityProjectileGeometry,
        immunityProjectileMaterial,
        'enemy',
        context.playerWorldPosition.clone().add(new Vector3(0, 0, 1)),
        new Vector3(0, 0, -1),
        100,
        20,
        1,
    )
    combat.projectiles.push(expiredShieldProjectile)
    scene.add(expiredShieldProjectile.mesh)
    combat.update(0.02)
    assert.equal(state.health, 60, 'enemy projectiles should damage the player after autopilot immunity expires')

    combat.spawnEnemy()
    const droppedEnemy = combat.enemies.at(-1)
    assert.ok(droppedEnemy)
    droppedEnemy.update(context.currentFlightPath, state.elapsedTime, 0, context.playerWorldPosition)
    const dropPosition = droppedEnemy.object.position.clone()
    droppedEnemy.attackCooldown = 0.4
    const frozenProjectile = new Projectile(
        immunityProjectileGeometry,
        immunityProjectileMaterial,
        'enemy',
        new Vector3(100, 100, 100),
        new Vector3(1, 0, 0),
        10,
        20,
        1,
    )
    combat.projectiles.push(frozenProjectile)
    scene.add(frozenProjectile.mesh)
    enemiesFrozen = true
    combat.update(0.1)
    assert.equal(droppedEnemy.object.position.equals(dropPosition), true, 'enemy movement should stop during Breakpoint')
    assert.equal(droppedEnemy.attackCooldown, 0.4, 'enemy attack cooldowns should freeze during Breakpoint')
    assert.equal(frozenProjectile.mesh.position.equals(new Vector3(100, 100, 100)), true, 'enemy projectiles should freeze during Breakpoint')
    enemiesFrozen = false
    combat.destroyEnemy(combat.enemies.length - 1)

    assert.equal(destroyedEvents.length, 1)
    assert.equal(destroyedEvents[0].position.equals(dropPosition), true)
    assert.equal(destroyedEvents[0].distance, droppedEnemy.distance)

    const enemyCountBeforeAutoAim = combat.enemies.length
    combat.startAutoAim(5)
    combat.update(0.016)
    assert.equal(combat.enemies.length, enemyCountBeforeAutoAim, 'Auto Aim should not destroy the target instantly')
    assert.ok(scene.getObjectByName('player-projectile'), 'Auto Aim should launch a visible player projectile')

    for (let frame = 0; frame < 10; frame += 1) combat.update(0.05)
    assert.equal(destroyedEvents.length, 2, 'Auto Aim projectile should damage and destroy the target after reaching it')

    combat.spawnEnemy()
    const hitTargetIndex = combat.enemies.length - 1
    assert.equal(combat.enemies[hitTargetIndex].maxHealth, 1)
    combat.hitEnemy(hitTargetIndex)
    const crosshair = createdElements.find((element) => element.className === 'aim-crosshair')
    assert.ok(crosshair.classList.contains('is-hit'), 'a confirmed hit should activate the visible hit marker')
})

test('Game ignores player damage while the autopilot shield remains active', () => {
    const game = Object.create(Game.prototype)
    game.state = { lifecycle: 'playing', health: 100 }
    game.autopilotRemaining = 0
    game.autopilotImmunityRemaining = 0.5
    game.events = { emit() { } }
    game.onCombatStatus = () => { }

    game.damagePlayer(20, 'enemy-projectile')
    assert.equal(game.state.health, 100)

    game.autopilotImmunityRemaining = 0
    game.damagePlayer(20, 'enemy-projectile')
    assert.equal(game.state.health, 80)
})

test('aim locks onto an aligned enemy and fires through a point beyond it', (testContext) => {
    const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
    const originalRandom = Math.random
    const createdElements = []
    const createElement = () => {
        const classes = new Set()
        const element = {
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
                contains: (name) => classes.has(name),
            },
            setAttribute() { },
            remove() { },
        }
        createdElements.push(element)
        return element
    }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement } })
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { addEventListener() { }, removeEventListener() { } },
    })

    const listeners = new Map()
    const canvas = {
        parentElement: { append() { } },
        addEventListener: (name, listener) => listeners.set(name, listener),
        removeEventListener() { },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    }
    const scene = new Scene()
    const camera = new PerspectiveCamera(65, 800 / 600, 0.1, 900)
    camera.position.set(0, 5, 18)
    camera.lookAt(0, 3.75, -105)
    camera.updateMatrixWorld()
    const state = { score: 0, health: 100, lifecycle: 'playing', difficulty: 'easy', elapsedTime: 0 }
    const context = {
        scene,
        camera,
        playerWorldPosition: new Vector3(0, 2.75, 0),
        playerForwardDirection: new Vector3(0, 0, -1),
        currentFlightPath: new StraightFlightPath(),
        flightProgress: 0,
        state,
        events: { emit() { } },
        areEnemiesFrozen: () => false,
        awardScore() { },
        damagePlayer() { },
        consumeFuel() { },
        restoreFuel() { },
    }
    const combat = new CombatSystem(canvas)
    combat.initialize(context)
    testContext.after(() => {
        combat.dispose()
        if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument)
        else delete globalThis.document
        if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
        else delete globalThis.window
        Math.random = originalRandom
    })

    Math.random = () => 0.5
    combat.spawnEnemy()
    Math.random = originalRandom
    const enemy = combat.enemies[0]
    enemy.update(context.currentFlightPath, state.elapsedTime, 0, context.playerWorldPosition)
    const aimPosition = enemy.object.position.clone().project(camera)
    listeners.get('pointermove')({
        clientX: (aimPosition.x + 1) * 400,
        clientY: (1 - aimPosition.y) * 300,
    })

    combat.update(0)
    assert.equal(createdElements[0].classList.contains('is-locked'), true)
    listeners.get('pointerdown')({ button: 0, preventDefault() { } })

    const projectile = scene.getObjectByName('player-projectile')
    assert.ok(projectile, 'player should fire a projectile')
    const expectedDirection = enemy.object.position.clone().sub(new Vector3(0, 2.75, -1.55)).normalize()
    const actualDirection = new Vector3(0, 0, 1).applyQuaternion(projectile.quaternion).normalize()
    assert.ok(actualDirection.dot(expectedDirection) > 0.99999, 'shot should travel from the aircraft through the locked enemy')
})