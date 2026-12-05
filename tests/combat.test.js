import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MeshBasicMaterial, SphereGeometry, Vector3 } from 'three'
import { Projectile } from '../src/combat/Projectile.ts'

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