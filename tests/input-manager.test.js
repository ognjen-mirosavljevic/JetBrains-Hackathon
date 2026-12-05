import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InputManager } from '../src/core/InputManager.ts'

test('InputManager requests power-up activation with Space', (testContext) => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalHTMLElement = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')
  const listeners = new Map()
  Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: class HTMLElement {} })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener: (name, listener) => listeners.set(name, listener),
      removeEventListener() {},
    },
  })
  testContext.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else delete globalThis.window
    if (originalHTMLElement) Object.defineProperty(globalThis, 'HTMLElement', originalHTMLElement)
    else delete globalThis.HTMLElement
  })

  const input = new InputManager()
  input.connect()
  const keydown = listeners.get('keydown')
  keydown({ code: 'Space', shiftKey: false, repeat: false, target: null, preventDefault() {} })
  assert.equal(input.consumePowerUpActivation(), 'Space')
  input.dispose()
})