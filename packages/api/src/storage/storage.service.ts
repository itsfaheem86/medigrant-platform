import { DeleteObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const PRESIGN_SECONDS = 5 * 60;

// Doctor photos and hospital logos go to S3 through presigned POST. The browser uploads directly, so the file never
// passes through the API. The policy enforces size and type, and the API checks the object again on confirm.
@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string | undefined;
  private readonly publicBaseUrl: string | undefined;

  constructor(config: ConfigService) {
    this.bucket = config.get<string>('S3_BUCKET');
    this.publicBaseUrl = config.get<string>('S3_PUBLIC_BASE_URL');
    const endpoint = config.get<string>('S3_ENDPOINT');
    this.client = new S3Client({
      region: config.get<string>('S3_REGION', 'us-east-1'),
      // A custom endpoint is only used for S3-compatible services in development. AWS uses the default.
      endpoint: endpoint || undefined,
      forcePathStyle: Boolean(endpoint),
      credentials: config.get<string>('S3_ACCESS_KEY_ID')
        ? {
            accessKeyId: config.getOrThrow<string>('S3_ACCESS_KEY_ID'),
            secretAccessKey: config.getOrThrow<string>('S3_SECRET_ACCESS_KEY'),
          }
        : undefined,
    });
  }

  private requireBucket(): string {
    if (!this.bucket) throw new ServiceUnavailableException('Image storage is not configured');
    return this.bucket;
  }

  // The keys are chosen here, so a client can only write under its own record's prefix.
  photoKeyPrefix(doctorId: string): string {
    return `doctors/${doctorId}/`;
  }

  logoKeyPrefix(hospitalId: string): string {
    return `hospitals/${hospitalId}/`;
  }

  async presignPhotoUpload(doctorId: string, contentType: string) {
    return this.presignImageUpload(this.photoKeyPrefix(doctorId), contentType);
  }

  async verifyPhotoObject(doctorId: string, key: string): Promise<void> {
    return this.verifyImageObject(this.photoKeyPrefix(doctorId), key);
  }

  // A presigned POST under `prefix`. The key is random, so uploads never overwrite each other.
  async presignImageUpload(prefix: string, contentType: string) {
    const bucket = this.requireBucket();
    const extension = PHOTO_TYPES[contentType];
    const key = `${prefix}${randomUUID()}.${extension}`;

    const { url, fields } = await createPresignedPost(this.client, {
      Bucket: bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, PHOTO_MAX_BYTES],
        ['eq', '$Content-Type', contentType],
      ],
      Fields: { 'Content-Type': contentType },
      Expires: PRESIGN_SECONDS,
    });
    return { url, fields, key, maxBytes: PHOTO_MAX_BYTES };
  }

  // Confirms that the uploaded object exists, is under the expected prefix, and is a permitted image.
  async verifyImageObject(prefix: string, key: string): Promise<void> {
    if (!key.startsWith(prefix)) {
      throw new ServiceUnavailableException('That image key does not belong to this record');
    }
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.requireBucket(), Key: key }));
    const size = head.ContentLength ?? 0;
    const type = head.ContentType ?? '';
    if (size < 1 || size > PHOTO_MAX_BYTES || !PHOTO_TYPES[type]) {
      await this.deletePhoto(key);
      throw new ServiceUnavailableException('The uploaded image is not a permitted type or is too large');
    }
  }

  async deletePhoto(key: string | null | undefined): Promise<void> {
    if (!key || !this.bucket) return;
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  // Public URL for a stored image. Production points this at CloudFront in front of the bucket.
  publicUrl(key: string | null | undefined): string | null {
    if (!key || !this.publicBaseUrl) return null;
    return `${this.publicBaseUrl.replace(/\/$/, '')}/${key}`;
  }
}
