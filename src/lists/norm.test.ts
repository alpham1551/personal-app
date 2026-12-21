import { norm } from './norm'

test('norm drops Romanian diacritics and lower-cases', () => {
  expect(norm('Ouă Pâine ȘNIȚEL Țuică')).toBe('oua paine snitel tuica')
})
