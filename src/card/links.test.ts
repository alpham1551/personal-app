import { linkedinUrl, revolutUrl, shortLink, whatsappUrl } from './links'

// Made-up handles and numbers.
test('LinkedIn: with or without https/www, closing slash kept as typed; other sites refused', () => {
  expect(linkedinUrl('linkedin.com/in/sample-name')).toEqual({ url: 'https://linkedin.com/in/sample-name' })
  expect(linkedinUrl(' https://www.linkedin.com/in/sample-name/ ')).toEqual({ url: 'https://www.linkedin.com/in/sample-name/' })
  expect(linkedinUrl('https://example.com/in/x')).toHaveProperty('error')
  expect(linkedinUrl('')).toEqual({ url: null })
})

test('WhatsApp: wa.me link loses its share tag; numbers in any spacing get the country code', () => {
  expect(whatsappUrl('https://wa.me/40700000001?s=t')).toEqual({ url: 'https://wa.me/40700000001' })
  expect(whatsappUrl('+40 700 000 001')).toEqual({ url: 'https://wa.me/40700000001' })
  expect(whatsappUrl('0040 700 000 001')).toEqual({ url: 'https://wa.me/40700000001' })
  expect(whatsappUrl('0700 000 001')).toEqual({ url: 'https://wa.me/40700000001' })
  expect(whatsappUrl('12345')).toHaveProperty('error')
  expect(whatsappUrl('call me')).toHaveProperty('error')
  expect(whatsappUrl('  ')).toEqual({ url: null })
})

test('Revolut: @handle, bare handle or link → revolut.me/handle', () => {
  expect(revolutUrl('@samplehandle')).toEqual({ url: 'https://revolut.me/samplehandle' })
  expect(revolutUrl('SampleHandle')).toEqual({ url: 'https://revolut.me/samplehandle' })
  expect(revolutUrl('https://revolut.me/samplehandle/')).toEqual({ url: 'https://revolut.me/samplehandle' })
  expect(revolutUrl('two words')).toHaveProperty('error')
})

test('the short form drops scheme, www and the closing slash', () => {
  expect(shortLink('https://www.linkedin.com/in/sample-name/')).toBe('linkedin.com/in/sample-name')
  expect(shortLink('https://wa.me/40700000001')).toBe('wa.me/40700000001')
})
