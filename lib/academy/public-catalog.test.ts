import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isPublicCatalogCourse } from './public-catalog'

describe('Academia public catalog selection', () => {
  it('hides the progressive route blocks and legacy hidden course', () => {
    for (const slug of [
      '01-genesis',
      '02-fundamentos',
      '03-praxis',
      '04-validacion',
      '05-portal-clinico',
      'curso-online',
    ]) {
      assert.equal(isPublicCatalogCourse({ slug }), false)
    }
  })

  it('keeps individually purchasable published courses', () => {
    assert.equal(isPublicCatalogCourse({ slug: 'escucha-clinica-patrones' }), true)
    assert.equal(
      isPublicCatalogCourse({ slug: 'programa-avanzado-logica-discurso-clinica' }),
      true
    )
  })
})
