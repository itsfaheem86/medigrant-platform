import { isOriginAllowed } from './origin';

describe('isOriginAllowed', () => {
  const allowed = ['https://clinic.example.test', 'http://localhost:4000'];

  it('accepts an origin on the hospital list', () => {
    expect(isOriginAllowed('https://clinic.example.test', allowed)).toBe(true);
  });

  it('rejects an origin that is not on the list, including a near match', () => {
    expect(isOriginAllowed('https://evil.example.test', allowed)).toBe(false);
    expect(isOriginAllowed('https://clinic.example.test.evil.example', allowed)).toBe(false);
  });

  it('rejects a request with no Origin header', () => {
    expect(isOriginAllowed(undefined, allowed)).toBe(false);
  });
});
