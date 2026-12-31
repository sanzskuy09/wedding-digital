import test from 'node:test'
import assert from 'node:assert/strict'
import { playTing } from '../src/lib/ting.js'

test('tanpa Web Audio tidak melempar galat', () => {
  assert.doesNotThrow(() => playTing(0, undefined))
})

test('dua nada dijadwalkan setelah jeda', () => {
  const starts = []
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }
  class Fake {
    currentTime = 10
    destination = {}
    resume() { return Promise.resolve() }
    close() { return Promise.resolve() }
    createOscillator() { return { frequency: {}, connect: node => node, start: at => starts.push(at), stop() {} } }
    createGain() { return { gain: param, connect: node => node } }
  }
  playTing(0.6, Fake)
  assert.equal(starts.length, 2)
  assert.ok(starts[0] >= 10.6 && starts[1] > starts[0])
})
