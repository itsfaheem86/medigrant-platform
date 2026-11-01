import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { assertProductionConfig } from './config';

async function bootstrap() {
  // AppModule loads the .env file, so the check runs after it is imported.
  assertProductionConfig();
  // A worker, not a web server: it reads the notification queue until it is stopped.
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  console.log('Notifications worker started');
}

bootstrap();
