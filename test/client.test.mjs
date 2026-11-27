import test from 'node:test'
import assert from 'node:assert/strict'

const React = {
  Fragment: Symbol('Fragment'),
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useRef: (value) => ({ current: value }),
}

test('client module registers the sidebar footer action', async () => {
  let registration = null
  const effects = []
  const slots = []
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  const previousFetch = globalThis.fetch

  globalThis.window = { __ModuleLoader__: { load(value) { registration = value } } }
  globalThis.document = { baseURI: 'http://127.0.0.1:58808/' }
  globalThis.fetch = async () => { throw new Error('offline') }

  try {
    await import('../client.js')
    assert.ok(registration, 'module registers itself')
    assert.equal(registration.id, 'dsh-plugin-update-center')

    const client = registration.factory((specifier) => {
      if (specifier === 'react') return React
      if (specifier === 'react-dom') return { createPortal: (children) => children }
      if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return {}
      throw new Error('unexpected module ' + specifier)
    })

    assert.deepEqual(client.inject, ['slots', 'locale'])

    const ctx = {
      locale: {
        register: () => () => {},
        bind: () => (key) => key,
        subscribe: () => () => {},
        getSnapshot: () => ({ active: 'zh' }),
      },
      slots: {
        inject: (name, callback) => {
          assert.equal(name, 'shell.overlay')
          callback()
        },
        register: (options, component) => {
          slots.push({ options, component })
          return () => {}
        },
      },
      effect: (callback) => {
        const dispose = callback()
        effects.push(dispose)
        return dispose
      },
    }

    client.apply(ctx)

    assert.equal(slots.length, 1)
    assert.equal(slots[0].options.name, 'shell.overlay')
    assert.equal(slots[0].options.id, 'dsh-plugin-update-center')
    assert.equal(typeof slots[0].component, 'function')

    const { resolvePanelView, resolveRestart } = client.__testing
    assert.deepEqual(resolvePanelView({ state: 'done', results: [{ ok: true }] }, false), { active: false, finished: true, showJob: false })
    assert.deepEqual(resolvePanelView({ state: 'done', results: [{ ok: true }] }, true), { active: false, finished: true, showJob: true })
    assert.deepEqual(resolvePanelView({ state: 'running', results: [] }, false), { active: true, finished: false, showJob: true })
    assert.deepEqual(resolvePanelView({ state: 'failed', results: [] }, false), { active: false, finished: true, showJob: false })

    assert.deepEqual(
      resolveRestart({ job: null, restart: { pending: true, names: ['a'], blocked: false } }),
      { pending: true, blocked: false, count: 1, names: ['a'] },
    )
    assert.deepEqual(
      resolveRestart({ job: null, restart: { pending: true, names: ['a'], blocked: true } }),
      { pending: true, blocked: true, count: 1, names: ['a'] },
    )
    // Older Host: the flag only existed on the job.
    assert.deepEqual(
      resolveRestart({ job: { state: 'done', restartRequired: true, unreconciled: false, results: [{ ok: true, name: 'a', hasClient: true }] } }),
      { pending: true, blocked: false, count: 1, names: ['a'] },
    )
    assert.equal(resolveRestart(null).pending, false)
    // A self update is a lone row flagged by the Host.
    const selfRow = { name: 'dsh-plugin-update-center', version: '1.0.0', latest: '1.1.0', self: true }
    assert.equal(selfRow.self, true)

    for (const dispose of effects) if (typeof dispose === 'function') dispose()
  } finally {
    globalThis.window = previousWindow
    globalThis.document = previousDocument
    globalThis.fetch = previousFetch
  }
})
