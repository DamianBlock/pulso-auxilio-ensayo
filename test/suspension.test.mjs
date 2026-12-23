import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contractJob, createJob, fixture } from './support/http.mjs'

test('la suspensión corta el acceso a pedidos activos e históricos sin borrar la deuda', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const admin = await session('admin')
  const finished = await createJob(driver)
  const { commission } = await contractJob(driver, provider, finished)
  for (const status of ['en_route', 'arrived', 'working', 'completed']) {
    await provider.api(finished + '/status', { status })
  }
  const active = await createJob(driver)
  await contractJob(driver, provider, active)
  await driver.api(active + '/messages', { body: 'Referencia privada de prueba' })
  const approve = approved => admin.api('/api/admin/approve', { id: provider.user.id, approved })
  await approve(0)
  assert.deepEqual((await provider.api('/api/jobs')).jobs, [])
  for (const path of [active, finished]) {
    await provider.denied(path, undefined, [403])
    await provider.denied(path + '/messages', { body: 'Intento de contacto' }, [403])
    await provider.denied(path + '/incidents', { body: 'Intento de reporte' }, [403])
  }
  await provider.denied(active + '/status', { status: 'en_route' }, [403])
  assert.equal((await provider.api('/api/account')).balance, commission)
  assert.equal((await driver.api(active)).job.status, 'accepted')
  assert.equal((await admin.api(finished)).job.status, 'completed')
  await approve(1)
  assert.equal((await provider.api(active)).messages.length, 1)
  await provider.api(active + '/status', { status: 'en_route' })
  await approve(0)
  await admin.api(active + '/status', { status: 'cancelled' })
  assert.equal((await driver.api(active)).job.status, 'cancelled')
  assert.equal((await provider.api('/api/account')).balance, commission)
})
