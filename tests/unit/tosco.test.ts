import assert from 'node:assert/strict'
import test from 'node:test'
import { getPosSaleClassification, TOSCO_CATEGORY } from '../../lib/tosco'

test('non-Tosco POS sales do not enter the fulfillment queue', () => {
  assert.deepEqual(getPosSaleClassification(['Sembako', 'Minuman']), {
    orderType: 'POS',
    fulfillmentStatus: null,
  })
})

test('Tosco-only POS sales use the Tosco fulfillment lifecycle', () => {
  assert.deepEqual(getPosSaleClassification([TOSCO_CATEGORY]), {
    orderType: 'TOSCO',
    fulfillmentStatus: 'WAITING',
  })
})

test('mixed POS sales use the Tosco fulfillment lifecycle', () => {
  assert.deepEqual(getPosSaleClassification(['Sembako', TOSCO_CATEGORY]), {
    orderType: 'TOSCO',
    fulfillmentStatus: 'WAITING',
  })
})
