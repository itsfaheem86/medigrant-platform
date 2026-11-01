// Refuses to start in production with settings that would drop email without any error. Local development
// logs email instead of sending it, and points at ElasticMQ, so both are wrong in production.
export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  const problems = ['DATABASE_URL', 'SQS_QUEUE_URL', 'SES_FROM_EMAIL'].filter((key) => !env[key]);
  if (env.EMAIL_TRANSPORT !== 'ses') problems.push('EMAIL_TRANSPORT must be ses');
  if (env.SQS_ENDPOINT) problems.push('SQS_ENDPOINT must not be set (it points at local ElasticMQ)');
  if (problems.length > 0) {
    throw new Error(`Refusing to start in production: ${problems.join('; ')}`);
  }
}
