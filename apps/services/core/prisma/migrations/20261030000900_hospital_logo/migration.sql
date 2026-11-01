-- Hospital logo: the S3 key of the uploaded image. Null until the hospital admin uploads one.
ALTER TABLE "Hospital" ADD COLUMN "logoKey" TEXT;
