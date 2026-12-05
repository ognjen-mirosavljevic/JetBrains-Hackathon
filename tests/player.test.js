import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Quaternion, Vector2 } from 'three'
import { Player } from '../src/player/Player.ts'
import { StraightFlightPath } from '../src/world/FlightPath.ts'

test('steering, climbing, and aircraft response get faster with flight speed', () => {
  const path = new StraightFlightPath()
  const movement = new Vector2(1, 1).normalize()
  const slowerPlayer = new Player()
  const fasterPlayer = new Player()

  try {
    slowerPlayer.update(path, 0, movement, 0.1, 1)
    fasterPlayer.update(path, 0, movement, 0.1, 2)

    assert.ok(fasterPlayer.worldPosition.x > slowerPlayer.worldPosition.x)
    assert.ok(fasterPlayer.worldPosition.y > slowerPlayer.worldPosition.y)
    assert.ok(
      new Quaternion().angleTo(fasterPlayer.object.quaternion)
        > new Quaternion().angleTo(slowerPlayer.object.quaternion),
    )
  } finally {
    slowerPlayer.dispose()
    fasterPlayer.dispose()
  }
})