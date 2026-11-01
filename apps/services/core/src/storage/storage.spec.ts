// Checks the presigned POST policy. Signing is local, so no S3 call is made.
// Nest packages are ESM-only here, so the spec swaps in the two decorators and exceptions the service uses.
jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));
jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  ServiceUnavailableException: class ServiceUnavailableException extends Error {},
}));

import { StorageService, PHOTO_MAX_BYTES } from './storage.service';

const config = (values: Record<string, string>) => ({
  get: (key: string, fallback?: string) => values[key] ?? fallback,
  getOrThrow: (key: string) => {
    if (!values[key]) throw new Error(`missing ${key}`);
    return values[key];
  },
});

const env = {
  S3_BUCKET: 'medigrant-public',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY_ID: 'AKIATESTONLY',
  S3_SECRET_ACCESS_KEY: 'test-secret-only',
  S3_PUBLIC_BASE_URL: 'https://photos.example.test/',
};

describe('StorageService presigned photo uploads', () => {
  const service = new StorageService(config(env) as any);

  it('signs a policy that caps the size at 2 MB and fixes the content type', async () => {
    const doctorId = 'doc_123';
    const presigned = await service.presignPhotoUpload(doctorId, 'image/png');

    expect(presigned.key.startsWith(`doctors/${doctorId}/`)).toBe(true);
    expect(presigned.key.endsWith('.png')).toBe(true);
    expect(presigned.maxBytes).toBe(PHOTO_MAX_BYTES);
    expect(presigned.url).toContain('medigrant-public');

    const policy = JSON.parse(Buffer.from(presigned.fields.Policy, 'base64').toString('utf8'));
    expect(policy.conditions).toEqual(
      expect.arrayContaining([
        ['content-length-range', 1, PHOTO_MAX_BYTES],
        ['eq', '$Content-Type', 'image/png'],
      ]),
    );
    expect(presigned.fields['Content-Type']).toBe('image/png');
  });

  it('uses the extension that matches the chosen type', async () => {
    const jpeg = await service.presignPhotoUpload('doc_1', 'image/jpeg');
    const webp = await service.presignPhotoUpload('doc_1', 'image/webp');
    expect(jpeg.key.endsWith('.jpg')).toBe(true);
    expect(webp.key.endsWith('.webp')).toBe(true);
  });

  it('builds the public URL from the configured base, without a double slash', () => {
    expect(service.publicUrl('doctors/doc_1/photo.jpg')).toBe('https://photos.example.test/doctors/doc_1/photo.jpg');
    expect(service.publicUrl(null)).toBeNull();
  });

  it('refuses to presign when no bucket is configured', async () => {
    const unconfigured = new StorageService(config({}) as any);
    await expect(unconfigured.presignPhotoUpload('doc_1', 'image/png')).rejects.toThrow();
  });
});
