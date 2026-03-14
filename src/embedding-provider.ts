import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";

export const DEFAULT_EMBEDDING_MODEL = "qwen/qwen3-embedding-8b";

const envSchema = z.object({
  OPENROUTER_API_KEY: z.string().min(1, "OPENROUTER_API_KEY is required"),
});

export function createEmbeddingModel(modelId = DEFAULT_EMBEDDING_MODEL) {
  const env = envSchema.parse(process.env);
  const openrouter = createOpenRouter({
    apiKey: env.OPENROUTER_API_KEY,
  });

  return openrouter.textEmbeddingModel(modelId);
}
