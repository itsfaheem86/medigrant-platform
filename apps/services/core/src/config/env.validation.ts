import { plainToInstance, Type } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsOptional, IsString, validateSync } from 'class-validator';

class EnvironmentVariables {
  @IsString()
  @IsNotEmpty()
  DATABASE_APP_URL!: string;

  @IsString()
  @IsNotEmpty()
  JWT_SECRET!: string;

  @Type(() => Number)
  @IsNumber()
  PORT: number = 3001;

  @IsString()
  CORS_ORIGINS: string = '';

  // Billing changes from the payments service, and the queue that carries access changes to it.
  @IsOptional() @IsString() ACCESS_QUEUE_URL?: string;
  @IsOptional() @IsString() BILLING_QUEUE_URL?: string;

  // Where Stripe sends the browser after checkout.
  @IsOptional() @IsString() APP_PUBLIC_URL?: string;

  // The notification queue. Emails are written to the outbox either way, but in production the relay must reach SQS.
  @IsOptional() @IsString() SQS_QUEUE_URL?: string;
  @IsOptional() @IsString() SQS_ENDPOINT?: string;
  @IsOptional() @IsString() NODE_ENV?: string;

  // Photo storage (S3). Optional at startup; photo endpoints return 503 until these are set.
  @IsOptional() @IsString() S3_BUCKET?: string;
  @IsOptional() @IsString() S3_REGION?: string;
  @IsOptional() @IsString() S3_ENDPOINT?: string;
  @IsOptional() @IsString() S3_ACCESS_KEY_ID?: string;
  @IsOptional() @IsString() S3_SECRET_ACCESS_KEY?: string;
  @IsOptional() @IsString() S3_PUBLIC_BASE_URL?: string;

  // The chat assistant is optional at startup. Chat endpoints return 503 without a key.
  @IsOptional() @IsString() ANTHROPIC_API_KEY?: string;
  @IsOptional() @IsString() ANTHROPIC_MODEL?: string;
}

export function validateEnv(config: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: true });
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration: ${errors.toString()}`);
  }
  // Without the queue, booking and reset emails would wait in the outbox forever. Refuse to start instead.
  if (validated.NODE_ENV === 'production') {
    const problems: string[] = [];
    if (!validated.SQS_QUEUE_URL) problems.push('SQS_QUEUE_URL is required');
    if (!validated.ACCESS_QUEUE_URL) problems.push('ACCESS_QUEUE_URL is required');
    if (!validated.BILLING_QUEUE_URL) problems.push('BILLING_QUEUE_URL is required');
    if (validated.SQS_ENDPOINT) problems.push('SQS_ENDPOINT must not be set (it points at local ElasticMQ)');
    if (problems.length > 0) throw new Error(`Refusing to start in production: ${problems.join('; ')}`);
  }
  return validated;
}
