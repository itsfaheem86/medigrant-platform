import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// The size of the vectors stored with each Q&A entry. Must match the vector column in the migration.
export const EMBEDDING_DIMENSIONS = 1024;

// Writes a pgvector literal such as [0.1,0.2,...] for use with ::vector.
export const toVectorLiteral = (vector: number[]) => `[${vector.join(',')}]`;

// Turns text into an embedding with Amazon Titan Text Embeddings V2 on Bedrock. Off unless EMBEDDINGS_ENABLED is
// "true", so the assistant keeps sending Q&A in its instructions. A failed call returns null and is logged: it never
// stops a Q&A save or a chat reply.
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger('Embeddings');
  private readonly client: BedrockRuntimeClient | null;
  private readonly modelId: string;

  constructor(config: ConfigService) {
    this.modelId = config.get<string>('EMBEDDING_MODEL_ID') ?? 'amazon.titan-embed-text-v2:0';
    this.client =
      config.get<string>('EMBEDDINGS_ENABLED') === 'true'
        ? new BedrockRuntimeClient({
            region: config.get<string>('EMBEDDING_REGION') ?? config.get<string>('S3_REGION', 'us-east-1'),
          })
        : null;
  }

  get enabled(): boolean {
    return this.client !== null;
  }

  async embed(text: string): Promise<number[] | null> {
    if (!this.client) return null;
    try {
      const res = await this.client.send(
        new InvokeModelCommand({
          modelId: this.modelId,
          contentType: 'application/json',
          accept: 'application/json',
          body: JSON.stringify({ inputText: text.slice(0, 8000), dimensions: EMBEDDING_DIMENSIONS, normalize: true }),
        }),
      );
      const body = JSON.parse(new TextDecoder().decode(res.body)) as { embedding?: number[] };
      return body.embedding?.length === EMBEDDING_DIMENSIONS ? body.embedding : null;
    } catch (err) {
      this.logger.error(`Embedding failed: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }
}
