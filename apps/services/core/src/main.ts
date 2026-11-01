import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { AppModule } from './app.module';

async function bootstrap() {
  // rawBody keeps the exact bytes of the Stripe webhook, which the signature check needs.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // The chat widget runs on hospital websites, so any origin may call /api/chat. Those requests carry no
  // cookies, and the server checks the hospital key and its origin list before doing anything.
  app.use('/api/chat', cors({ origin: true, credentials: false, methods: ['POST', 'OPTIONS'] }));
  app.enableCors({
    origin: config.get<string>('CORS_ORIGINS', '').split(',').filter(Boolean),
    credentials: true,
  });

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('Medigrant API').setVersion('0.1.0').build(),
  );
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(config.get<number>('PORT', 3001));
}

bootstrap();
