import {
  BoxGeometry,
  ConeGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Raycaster,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { FireInputSource } from '../core/GameAdapters.ts'
import { getEnemyAttackInterval, getEnemyHealth, getEnemyMaxCount, getEnemySpawnInterval } from '../gameplay/Progression.ts'
import type { GameContext } from '../shared/GameContext.ts'
import type { GameSystem } from '../shared/GameSystem.ts'
import { Enemy } from './Enemy.ts'
import { Projectile } from './Projectile.ts'

const PREVIEW_FIRE_RANGE = 115
const PREVIEW_SHOT_INTERVAL = 0.36

export class CombatSystem implements GameSystem {
  private readonly canvas?: HTMLCanvasElement
  private readonly remoteFire?: FireInputSource
  private readonly aimAtEnemies: boolean
  private readonly onStatusChange: (score: number, health: number) => void
  private readonly crosshair?: HTMLDivElement
  private readonly targetStatus?: HTMLDivElement
  private readonly damageFlash?: HTMLDivElement
  private readonly aimRaycaster?: Raycaster
  private readonly aimCoordinates = new Vector2()
  private readonly aimPoint = new Vector3()
  private readonly shotOrigin = new Vector3()
  private readonly shotDirection = new Vector3()
  private readonly aimTargetDelta = new Vector3()
  private readonly aimClosestPoint = new Vector3()
  private readonly enemyBodyGeometry = new ConeGeometry(0.62, 1.8, 8)
  private readonly enemyWingGeometry = new BoxGeometry(2.8, 0.13, 0.62)
  private readonly enemyMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.75,
    metalness: 0.32,
    roughness: 0.38,
  })
  private readonly projectileGeometry = new SphereGeometry(0.2, 8, 6)
  private readonly playerProjectileMaterial = new MeshBasicMaterial({ color: 0x76f2ff })
  private readonly enemyProjectileMaterial = new MeshBasicMaterial({ color: 0xff684c })
  private readonly enemies: Enemy[] = []
  private readonly projectiles: Projectile[] = []
  private context?: GameContext
  private lockedEnemy?: Enemy
  private nextSpawnTime: number = GAME_CONFIG.combat.enemyFirstSpawnDelay
  private initialWaveSpawned = false
  private nextEnemyId = 1
  private fireCooldown = 0
  private autoAimRemaining = 0
  private hitFeedbackRemaining = 0
  private isFiring = false
  private disposed = false

  constructor(source: HTMLCanvasElement | { input: FireInputSource; feedbackRoot?: HTMLElement; aimAtEnemies?: boolean }, onStatusChange: (score: number, health: number) => void = () => {}) {
    this.onStatusChange = onStatusChange
    this.aimAtEnemies = 'input' in source && source.aimAtEnemies === true
    this.enemyBodyGeometry.rotateX(Math.PI / 2)
    if ('input' in source) {
      this.remoteFire = source.input
      if (source.feedbackRoot) {
        this.damageFlash = document.createElement('div')
        this.damageFlash.className = 'combat-damage-flash'
        this.damageFlash.setAttribute('aria-hidden', 'true')
        source.feedbackRoot.append(this.damageFlash)
      }
      return
    }
    const canvas = this.canvas = source
    this.aimRaycaster = new Raycaster()
    this.crosshair = document.createElement('div')
    this.crosshair.className = 'aim-crosshair'
    this.crosshair.setAttribute('aria-hidden', 'true')
    this.crosshair.innerHTML = '<span></span><i></i>'
    this.crosshair.style.left = '50%'
    this.crosshair.style.top = '50%'
    this.targetStatus = document.createElement('div')
    this.targetStatus.className = 'combat-target-status'
    this.targetStatus.setAttribute('aria-hidden', 'true')
    this.targetStatus.hidden = true
    this.targetStatus.style.left = '50%'
    this.targetStatus.style.top = '50%'
    this.damageFlash = document.createElement('div')
    this.damageFlash.className = 'combat-damage-flash'
    this.damageFlash.setAttribute('aria-hidden', 'true')
    canvas.parentElement?.append(this.crosshair, this.targetStatus, this.damageFlash)

    canvas.addEventListener('pointermove', this.handlePointerMove)
    canvas.addEventListener('pointerdown', this.handlePointerDown)
    canvas.addEventListener('contextmenu', this.preventDefault)
    window.addEventListener('pointerup', this.handlePointerUp)
    window.addEventListener('blur', this.handleBlur)
  }

  initialize(context: GameContext): void {
    this.context = context
    this.onStatusChange(context.state.score, context.state.health)
  }

  update(deltaTime: number): void {
    const context = this.context
    if (!context || context.state.lifecycle !== 'playing') {
      this.lockedEnemy = undefined
      this.crosshair?.classList.remove('is-locked')
      if (this.targetStatus) this.targetStatus.hidden = true
      return
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - deltaTime)
    this.hitFeedbackRemaining = Math.max(0, this.hitFeedbackRemaining - deltaTime)
    const autoAimActive = this.autoAimRemaining > 0
    if (autoAimActive) this.autoAimRemaining = Math.max(0, this.autoAimRemaining - deltaTime)
    this.crosshair?.classList.toggle('is-hit', this.hitFeedbackRemaining > 0)
    const enemiesFrozen = context.areEnemiesFrozen()

    const elapsedTime = context.state.elapsedTime
    if (!enemiesFrozen && elapsedTime >= this.nextSpawnTime) {
      const spawnCount = this.initialWaveSpawned ? 1 : GAME_CONFIG.combat.enemyInitialSpawnCount
      for (let index = 0; index < spawnCount && this.enemies.length < getEnemyMaxCount(elapsedTime); index += 1) {
        const distance = context.flightProgress + GAME_CONFIG.combat.enemySpawnDistance
          + (this.initialWaveSpawned ? 0 : index * GAME_CONFIG.combat.enemyInitialSpawnSpacing)
        this.spawnEnemy(distance)
      }
      this.initialWaveSpawned = true
      this.nextSpawnTime = elapsedTime + getEnemySpawnInterval(elapsedTime, context.state.difficulty)
    }

    if (!enemiesFrozen) {
      for (let index = this.enemies.length - 1; index >= 0; index -= 1) {
        const enemy = this.enemies[index]!
        const distanceAhead = enemy.distance - context.flightProgress
        if (distanceAhead < -26) {
          this.removeEnemy(index)
          continue
        }

        const inAttackRange = distanceAhead > 4 && distanceAhead <= GAME_CONFIG.combat.enemyAttackRange
        enemy.update(context.currentFlightPath, elapsedTime, deltaTime, context.playerWorldPosition, inAttackRange)
        const settings = GAME_CONFIG.combat.difficulty[context.state.difficulty]
        if (inAttackRange && enemy.attackCooldown === 0) {
          enemy.beginAttack(getEnemyAttackInterval(context.state.difficulty))
          this.fireEnemyProjectile(enemy, settings.attackDamage)
        }
      }
    }

    this.updateAimLock()
    if (autoAimActive && this.fireCooldown === 0) this.fireAutoAimShot()
    else if ((this.remoteFire?.isHeld() ?? this.isFiring) && this.fireCooldown === 0) this.firePlayerProjectile()
    this.updateProjectiles(deltaTime, enemiesFrozen)
  }

  startAutoAim(durationSeconds: number): void {
    this.autoAimRemaining = Math.max(0, durationSeconds)
  }

  reset(): void {
    for (const enemy of this.enemies) enemy.dispose()
    for (const projectile of this.projectiles) projectile.dispose()
    this.enemies.length = 0
    this.projectiles.length = 0
    this.nextSpawnTime = GAME_CONFIG.combat.enemyFirstSpawnDelay
    this.initialWaveSpawned = false
    this.nextEnemyId = 1
    this.fireCooldown = 0
    this.autoAimRemaining = 0
    this.hitFeedbackRemaining = 0
    this.isFiring = false
    this.lockedEnemy = undefined
    this.crosshair?.classList.remove('is-hit', 'is-locked')
    if (this.targetStatus) {
      this.targetStatus.hidden = true
      this.targetStatus.textContent = ''
    }
    this.damageFlash?.classList.remove('is-active')
    if (this.context) this.onStatusChange(this.context.state.score, this.context.state.health)
  }

  dispose(): void {
    if (this.disposed) return
    this.reset()
    if (this.canvas) {
      this.canvas.removeEventListener('pointermove', this.handlePointerMove)
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
      this.canvas.removeEventListener('contextmenu', this.preventDefault)
      window.removeEventListener('pointerup', this.handlePointerUp)
      window.removeEventListener('blur', this.handleBlur)
    }
    this.crosshair?.remove()
    this.targetStatus?.remove()
    this.damageFlash?.remove()
    this.enemyBodyGeometry.dispose()
    this.enemyWingGeometry.dispose()
    this.enemyMaterial.dispose()
    this.projectileGeometry.dispose()
    this.playerProjectileMaterial.dispose()
    this.enemyProjectileMaterial.dispose()
    this.disposed = true
  }

  private spawnEnemy(distance?: number): void {
    const context = this.context
    if (!context) return
    const enemyHealth = getEnemyHealth(context.state.elapsedTime, context.state.difficulty)
    const horizontalOffset = (Math.random() * 2 - 1) * Math.min(GAME_CONFIG.flight.horizontalMovementLimit - 3, 13)
    const verticalOffset = Math.random() * 7 - 2.5
    const enemy = new Enemy(
      String(this.nextEnemyId++),
      this.enemyBodyGeometry,
      this.enemyWingGeometry,
      this.enemyMaterial,
      distance ?? context.flightProgress + GAME_CONFIG.combat.enemySpawnDistance,
      horizontalOffset,
      verticalOffset,
      enemyHealth,
    )
    context.scene.add(enemy.object)
    this.enemies.push(enemy)
  }

  private firePlayerProjectile(): void {
    const context = this.context
    if (!context || context.state.lifecycle !== 'playing') return
    this.updateAimLock()
    this.shotOrigin.copy(context.playerWorldPosition).addScaledVector(context.playerForwardDirection, 1.55)
    if (this.aimAtEnemies) {
      if (!this.setPreviewAimPoint(context)) return
    } else if (!this.aimRaycaster) {
      this.aimPoint.copy(this.shotOrigin).add(context.playerForwardDirection)
    } else if (this.lockedEnemy && this.enemies.includes(this.lockedEnemy)) {
      this.shotDirection.subVectors(this.lockedEnemy.object.position, this.shotOrigin).normalize()
      this.aimPoint.copy(this.lockedEnemy.object.position)
        .addScaledVector(this.shotDirection, GAME_CONFIG.combat.aimPointBehindTargetDistance)
    } else {
      this.aimPoint.copy(this.aimRaycaster.ray.origin).addScaledVector(this.aimRaycaster.ray.direction, 180)
    }
    this.shotDirection.subVectors(this.aimPoint, this.shotOrigin).normalize()
    this.projectiles.push(new Projectile(
      this.projectileGeometry,
      this.playerProjectileMaterial,
      'player',
      this.shotOrigin,
      this.shotDirection,
      GAME_CONFIG.combat.playerProjectileSpeed,
      GAME_CONFIG.combat.playerProjectileDamage,
      GAME_CONFIG.combat.playerProjectileLifetime,
    ))
    context.scene.add(this.projectiles[this.projectiles.length - 1]!.mesh)
    this.fireCooldown = this.aimAtEnemies ? PREVIEW_SHOT_INTERVAL : 1 / GAME_CONFIG.combat.playerFireRate
    context.events.emit('player-fired', undefined)
  }

  private setPreviewAimPoint(context: GameContext): boolean {
    context.camera.updateMatrixWorld()
    let target: Enemy | undefined
    let nearest = PREVIEW_FIRE_RANGE ** 2
    for (const enemy of this.enemies) {
      if (enemy.distance - context.flightProgress < 6) continue
      const position = enemy.object.position
      const distanceSquared = position.distanceToSquared(this.shotOrigin)
      if (distanceSquared >= nearest) continue
      const screen = this.aimTargetDelta.copy(position).project(context.camera)
      if (screen.z < -1 || screen.z > 1 || Math.abs(screen.x) > 0.86 || Math.abs(screen.y) > 0.78) continue
      target = enemy
      nearest = distanceSquared
    }
    if (!target) return false
    if (context.areEnemiesFrozen()) this.aimPoint.copy(target.object.position)
    else target.predictPosition(context.state.elapsedTime + Math.sqrt(nearest) / GAME_CONFIG.combat.playerProjectileSpeed, this.aimPoint)
    return true
  }

  private fireAutoAimShot(): void {
    const context = this.context
    if (!context || context.state.lifecycle !== 'playing') return

    let targetIndex = -1
    let nearestDistanceSquared = Number.POSITIVE_INFINITY
    for (let index = 0; index < this.enemies.length; index += 1) {
      const distanceSquared = this.enemies[index]!.object.position.distanceToSquared(context.playerWorldPosition)
      if (distanceSquared >= nearestDistanceSquared) continue
      nearestDistanceSquared = distanceSquared
      targetIndex = index
    }
    if (targetIndex < 0) return

    this.shotOrigin.copy(context.playerWorldPosition).addScaledVector(context.playerForwardDirection, 1.55)
    this.shotDirection.subVectors(this.enemies[targetIndex]!.object.position, this.shotOrigin).normalize()
    const projectile = new Projectile(
      this.projectileGeometry,
      this.playerProjectileMaterial,
      'player',
      this.shotOrigin,
      this.shotDirection,
      GAME_CONFIG.combat.playerProjectileSpeed,
      GAME_CONFIG.combat.playerProjectileDamage,
      GAME_CONFIG.combat.playerProjectileLifetime,
    )
    this.projectiles.push(projectile)
    context.scene.add(projectile.mesh)
    this.fireCooldown = 1 / GAME_CONFIG.combat.playerFireRate
    context.events.emit('player-fired', undefined)
  }

  private updateAimLock(): void {
    const context = this.context
    if (!context || !this.aimRaycaster || !this.crosshair || !this.targetStatus) return
    context.camera.updateMatrixWorld()
    this.aimRaycaster.setFromCamera(this.aimCoordinates, context.camera)

    let nearestDistance: number = GAME_CONFIG.combat.aimLockRange
    this.lockedEnemy = undefined
    for (const enemy of this.enemies) {
      this.aimTargetDelta.subVectors(enemy.object.position, this.aimRaycaster.ray.origin)
      const distance = this.aimTargetDelta.dot(this.aimRaycaster.ray.direction)
      if (distance <= 0 || distance >= nearestDistance) continue
      this.aimRaycaster.ray.at(distance, this.aimClosestPoint)
      if (this.aimClosestPoint.distanceToSquared(enemy.object.position) > GAME_CONFIG.combat.aimLockRadius ** 2) continue
      nearestDistance = distance
      this.lockedEnemy = enemy
    }
    this.crosshair.classList.toggle('is-locked', this.lockedEnemy !== undefined)
    this.targetStatus.hidden = this.lockedEnemy === undefined
    if (this.lockedEnemy) {
      this.targetStatus.textContent = `${context.state.difficulty.toUpperCase()} · ${this.lockedEnemy.health}/${this.lockedEnemy.maxHealth} HP`
    }
  }

  private fireEnemyProjectile(enemy: Enemy, damage: number): void {
    const context = this.context
    if (!context) return
    this.shotOrigin.copy(enemy.object.position)
    this.shotDirection.subVectors(context.playerWorldPosition, this.shotOrigin).normalize()
    this.shotOrigin.addScaledVector(this.shotDirection, 1.1)
    const projectile = new Projectile(
      this.projectileGeometry,
      this.enemyProjectileMaterial,
      'enemy',
      this.shotOrigin,
      this.shotDirection,
      GAME_CONFIG.combat.enemyProjectileSpeed,
      damage,
      GAME_CONFIG.combat.enemyProjectileLifetime,
    )
    this.projectiles.push(projectile)
    context.scene.add(projectile.mesh)
  }

  private updateProjectiles(deltaTime: number, enemiesFrozen: boolean): void {
    const context = this.context
    if (!context) return

    for (let projectileIndex = this.projectiles.length - 1; projectileIndex >= 0; projectileIndex -= 1) {
      const projectile = this.projectiles[projectileIndex]!
      if (enemiesFrozen && projectile.owner === 'enemy') continue
      projectile.update(deltaTime)
      let removeProjectile = projectile.expired

      if (!removeProjectile && projectile.owner === 'player') {
        for (let enemyIndex = this.enemies.length - 1; enemyIndex >= 0; enemyIndex -= 1) {
          const enemy = this.enemies[enemyIndex]!
          if (!projectile.intersectsSphere(enemy.object.position, GAME_CONFIG.combat.enemyHitRadius)) continue

          removeProjectile = true
          this.hitEnemy(enemyIndex)
          break
        }
      } else if (!removeProjectile && projectile.intersectsSphere(context.playerWorldPosition, GAME_CONFIG.combat.playerHitRadius)) {
        removeProjectile = true
        this.damagePlayer(projectile.damage, 'enemy-projectile')
      }

      if (removeProjectile) this.removeProjectile(projectileIndex)
    }
  }

  private hitEnemy(index: number): void {
    const enemy = this.enemies[index]
    if (!enemy) return
    this.hitFeedbackRemaining = 0.42
    const destroyed = enemy.receiveHit()
    this.crosshair?.classList.add('is-hit')
    if (destroyed) this.destroyEnemy(index)
  }

  private destroyEnemy(index: number): void {
    const context = this.context
    const enemy = this.enemies[index]
    if (!context || !enemy) return
    const score = GAME_CONFIG.combat.difficulty[context.state.difficulty].enemyPoints
    context.events.emit('enemy-destroyed', {
      enemyId: enemy.id,
      score,
      position: enemy.object.position.clone(),
      distance: enemy.distance,
    })
    context.awardScore(score, 'enemy')
    this.removeEnemy(index)
  }

  private damagePlayer(amount: number, sourceId: string): void {
    const context = this.context
    if (!context || context.state.lifecycle !== 'playing' || context.isPlayerDamageImmune()) return
    context.damagePlayer(amount, sourceId)
    if (this.damageFlash) {
      this.damageFlash.classList.remove('is-active')
      void this.damageFlash.offsetWidth
      this.damageFlash.classList.add('is-active')
    }

    if (context.state.health === 0) this.isFiring = false
  }

  private removeEnemy(index: number): void {
    this.enemies[index]?.dispose()
    this.enemies.splice(index, 1)
  }

  private removeProjectile(index: number): void {
    this.projectiles[index]?.dispose()
    this.projectiles.splice(index, 1)
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.canvas || !this.crosshair || !this.targetStatus) return
    const bounds = this.canvas.getBoundingClientRect()
    if (bounds.width === 0 || bounds.height === 0) return
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    this.aimCoordinates.set((x / bounds.width) * 2 - 1, -(y / bounds.height) * 2 + 1)
    this.crosshair.style.left = `${x}px`
    this.crosshair.style.top = `${y}px`
    this.targetStatus.style.left = `${x}px`
    this.targetStatus.style.top = `${y}px`
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    event.preventDefault()
    this.isFiring = true
    if (this.fireCooldown === 0) this.firePlayerProjectile()
  }

  private readonly handlePointerUp = (): void => { this.isFiring = false }
  private readonly handleBlur = (): void => { this.isFiring = false }
  private readonly preventDefault = (event: Event): void => event.preventDefault()
}
