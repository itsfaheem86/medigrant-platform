import { newDoctorSlug, slugify, SLUG_PATTERN } from './slug';

describe('slugify', () => {
  it('turns a display name into a lowercase hyphenated slug', () => {
    expect(slugify('Dr. Sara Ahmed')).toBe('dr-sara-ahmed');
  });

  it('removes accents and symbols', () => {
    expect(slugify('Dr. José Núñez, MD!')).toBe('dr-jose-nunez-md');
  });

  it('falls back to a default when nothing usable is left', () => {
    expect(slugify('!!!')).toBe('doctor');
  });
});

describe('newDoctorSlug', () => {
  it('always matches the slug format the API accepts', () => {
    for (const name of ['Dr. Sara Ahmed', 'Dr. Sara Ahmed', 'Omar  Khan', '  ']) {
      expect(newDoctorSlug(name)).toMatch(SLUG_PATTERN);
    }
  });

  it('gives two doctors with the same name different slugs', () => {
    expect(newDoctorSlug('Dr. Sara Ahmed')).not.toBe(newDoctorSlug('Dr. Sara Ahmed'));
  });
});
