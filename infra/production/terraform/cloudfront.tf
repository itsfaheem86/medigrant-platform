# CloudFront in front of the uploads bucket, for public images only: doctor photos (doctors/) and hospital
# logos (hospitals/). Visit attachments (visits/) are patient records, so the bucket policy below never lets
# CloudFront read them, and they stay reachable only through the API's signed links.
#
# How a public image is served: browser -> CloudFront (cached at the edge) -> private S3 bucket (CloudFront signs the
# request with OAC, so the bucket can stay private). The API puts the CloudFront URL in S3_PUBLIC_BASE_URL.

# Origin Access Control: lets CloudFront sign its requests to S3 with SigV4. It replaces the older Origin Access
# Identity, which AWS no longer recommends.
resource "aws_cloudfront_origin_access_control" "uploads" {
  name                              = "${var.cluster_name}-uploads"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# The CDN itself.
resource "aws_cloudfront_distribution" "uploads" {
  enabled         = true
  is_ipv6_enabled = true
  comment         = "${var.cluster_name} public uploads (doctor photos, hospital logos)"
  # Includes Asian edge locations, which matters for a Sydney or Singapore audience.
  price_class = "PriceClass_200"

  # The origin is the bucket's regional endpoint. OAC above is what authorizes the request.
  origin {
    domain_name              = aws_s3_bucket.uploads.bucket_regional_domain_name
    origin_id                = "uploads"
    origin_access_control_id = aws_cloudfront_origin_access_control.uploads.id
  }

  # Only GET and HEAD are allowed. Uploads go directly to S3, not through CloudFront.
  default_cache_behavior {
    target_origin_id       = "uploads"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    # AWS managed "CachingOptimized" policy.
    cache_policy_id = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  }

  # No geographic blocking.
  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  # Uses the default *.cloudfront.net certificate. Add a custom domain and ACM certificate here to change this.
  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# Only this distribution can read, and only the two public prefixes. Everything else stays private.
# The SourceArn condition ties the permission to this one distribution, so no other CloudFront distribution can read the bucket.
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

# Attaches the policy above to the bucket. Its only Allow is the CloudFront read on the two public prefixes.
resource "aws_s3_bucket_policy" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  policy = data.aws_iam_policy_document.uploads_cloudfront.json
}

# Printed after apply. Copy it into the API's S3_PUBLIC_BASE_URL setting.
output "public_base_url" {
  description = "Set as S3_PUBLIC_BASE_URL in the API config"
  value       = "https://${aws_cloudfront_distribution.uploads.domain_name}"
}
