-- Object key of the doctor's public photo in S3 (or MinIO locally). The public URL is built from the
-- configured base URL, so the key stays valid if the CDN or bucket domain changes.
ALTER TABLE "Doctor" ADD COLUMN "photoKey" TEXT;
