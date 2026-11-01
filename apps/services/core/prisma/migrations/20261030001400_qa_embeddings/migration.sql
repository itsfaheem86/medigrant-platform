-- Retrieval for the assistant: each Q&A entry gets an embedding, and the assistant searches by similarity.
-- pgvector runs inside the same Postgres as everything else, so the row-level security on QaEntry still applies.
-- Hand-written: Prisma cannot describe the vector type.

CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE "QaEntry" ADD COLUMN "embedding" vector(1024);
ALTER TABLE "QaEntry" ADD COLUMN "embeddedAt" TIMESTAMP(3);

-- Approximate nearest-neighbour index for cosine distance. Searches also filter by hospital, which the index works with.
CREATE INDEX "QaEntry_embedding_idx" ON "QaEntry" USING hnsw ("embedding" vector_cosine_ops);
