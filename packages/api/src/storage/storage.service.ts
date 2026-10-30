import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
// Visit attachments are photos or PDFs, up to 10 MB.
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_TYPES: Record<string, string> = {
  ...PHOTO_TYPES,
  'application/pdf': 'pdf',
};
const PRESIGN_SECONDS = 5 * 60;

// Doctor photos, hospital logos and visit attachments go to S3 through presigned POST. The browser uploads directly,
// so the file never passes through the API. The policy enforces size and type, and the API checks the object again on
// confirm.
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

  attachmentKeyPrefix(bookingId: string): string {
    return `visits/${bookingId}/`;
  }

  async presignPhotoUpload(doctorId: string, contentType: string) {
    return this.presign(this.photoKeyPrefix(doctorId), contentType, PHOTO_TYPES, PHOTO_MAX_BYTES);
  }

  async verifyPhotoObject(doctorId: string, key: string): Promise<void> {
    return this.verify(this.photoKeyPrefix(doctorId), key, PHOTO_TYPES, PHOTO_MAX_BYTES);
  }

  // Images for the hospital logo.
  async presignImageUpload(prefix: string, contentType: string) {
    return this.presign(prefix, contentType, PHOTO_TYPES, PHOTO_MAX_BYTES);
  }

  async verifyImageObject(prefix: string, key: string): Promise<void> {
    return this.verify(prefix, key, PHOTO_TYPES, PHOTO_MAX_BYTES);
  }

  // Photos and PDFs for a visit note.
  async presignAttachmentUpload(prefix: string, contentType: string) {
    return this.presign(prefix, contentType, ATTACHMENT_TYPES, ATTACHMENT_MAX_BYTES);
  }

  async verifyAttachmentObject(prefix: string, key: string): Promise<void> {
    return this.verify(prefix, key, ATTACHMENT_TYPES, ATTACHMENT_MAX_BYTES);
  }

  // A presigned POST under `prefix`. The key is random, so uploads never overwrite each other.
  private async presign(prefix: string, contentType: string, types: Record<string, string>, maxBytes: number) {
    const bucket = this.requireBucket();
    const extension = types[contentType];
    if (!extension) throw new ServiceUnavailableException('That file type is not allowed');
    const key = `${prefix}${randomUUID()}.${extension}`;

    const { url, fields } = await createPresignedPost(this.client, {
      Bucket: bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, maxBytes],
        ['eq', '$Content-Type', contentType],
      ],
      Fields: { 'Content-Type': contentType },
      Expires: PRESIGN_SECONDS,
    });
    return { url, fields, key, maxBytes };
  }

  // The type and size S3 recorded for an object, after it has been verified.
  async contentTypeOf(key: string): Promise<string> {
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.requireBucket(), Key: key }));
    return head.ContentType ?? 'application/octet-stream';
  }

  async sizeOf(key: string): Promise<number> {
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.requireBucket(), Key: key }));
    return head.ContentLength ?? 0;
  }

  // Confirms that the uploaded object exists, is under the expected prefix, and is a permitted type and size.
  private async verify(prefix: string, key: string, types: Record<string, string>, maxBytes: number): Promise<void> {
    if (!key.startsWith(prefix)) {
      throw new ServiceUnavailableException('That file key does not belong to this record');
    }
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.requireBucket(), Key: key }));
    const size = head.ContentLength ?? 0;
    const type = head.ContentType ?? '';
    if (size < 1 || size > maxBytes || !types[type]) {
      await this.deletePhoto(key);
      throw new ServiceUnavailableException('The uploaded file is not a permitted type or is too large');
    }
  }

  async deletePhoto(key: string | null | undefined): Promise<void> {
    if (!key || !this.bucket) return;
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  // A link to read one private file, valid for a few minutes. Visit attachments use this, so the bucket stays private
  // and a link stops working soon after it has been shared.
  async signedDownloadUrl(key: string, filename: string, seconds = 300): Promise<string | null> {
    if (!this.bucket) return null;
    const safeName = filename.replace(/["\r\n]/g, '');
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentDisposition: `inline; filename="${safeName}"` }),
      { expiresIn: seconds },
    );
  }

  // Public URL for a stored file. Production points this at CloudFront in front of the bucket.
  publicUrl(key: string | null | undefined): string | null {
    if (!key || !this.publicBaseUrl) return null;
    return `${this.publicBaseUrl.replace(/\/$/, '')}/${key}`;
  }
}
