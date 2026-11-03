# CloudFront in front of the uploads bucket, for public images only: doctor photos (doctors/) and hospital
# logos (hospitals/). Visit attachments (visits/) are patient records, so the bucket policy below never lets
# CloudFront read them, and they stay reachable only through the API's signed links.

resource "aws_cloudfront_origin_access_control" "uploads" {
  name                              = "${var.cluster_name}-uploads"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "uploads" {
  enabled         = true
  is_ipv6_enabled = true
  comment         = "${var.cluster_name} public uploads (doctor photos, hospital logos)"
  # Includes Asian edge locations, which matters for a Sydney or Singapore audience.
  price_class = "PriceClass_200"

  origin {
    domain_name              = aws_s3_bucket.uploads.bucket_regional_domain_name
    origin_id                = "uploads"
    origin_access_control_id = aws_cloudfront_origin_access_control.uploads.id
  }

  default_cache_behavior {
    target_origin_id       = "uploads"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    # AWS managed "CachingOptimized" policy.
    cache_policy_id = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# Only this distribution can read, and only the two public prefixes. Everything else stays private.
data "aws_iam_policy_document" "uploads_cloudfront" {
  statement {
    sid       = "CloudFrontReadPublicPrefixes"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/doctors/*", "${aws_s3_bucket.uploads.arn}/hospitals/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.uploads.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  policy = data.aws_iam_policy_document.uploads_cloudfront.json
}

output "public_base_url" {
  description = "Set as S3_PUBLIC_BASE_URL in the API config"
  value       = "https://${aws_cloudfront_distribution.uploads.domain_name}"
}
