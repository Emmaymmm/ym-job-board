import { expect, test } from 'vitest'
import { withoutPlace } from './tailor'

test('withoutPlace drops Shanghai from the header location only', () => {
  const sh = /shanghai|上海/i
  expect(withoutPlace('+60 1 | a@b.com | Malaysia; Shanghai,China; Amsterdam | emmaymmm.github.io', sh)).toBe('+60 1 | a@b.com | Malaysia; Amsterdam | emmaymmm.github.io')
  expect(withoutPlace('187 | e@x.com | 上海 | 作品集：emmaymmm.github.io', sh)).toBe('187 | e@x.com | 作品集：emmaymmm.github.io')
  expect(withoutPlace('Shanghai\nOpen to work', sh)).toBe('Open to work')
})
