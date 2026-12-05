import { GoogleGenAI } from "@google/genai";

// The database column is vector(1024), so every embedding must be 1024 numbers long.
export const EMBEDDING_DIMENSIONS = 1024;

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  throw new Error("GEMINI_API_KEY is missing. Add it to .env.local");
}

const ai = new GoogleGenAI({ apiKey });

function normalize(vector: number[]): number[] {
  const length = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  return length === 0 ? vector : vector.map((v) => v / length);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Turn text into embeddings.
 * Use kind "document" when storing docs and "query" when searching.
 * To switch providers later (Voyage, OpenAI), only this file needs to change.
 */
export async function embedTexts(
  texts: string[],
  kind: "document" | "query" = "document"
): Promise<number[][]> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await ai.models.embedContent({
        model: "gemini-embedding-001",
        contents: texts,
        config: {
          taskType: kind === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
          outputDimensionality: EMBEDDING_DIMENSIONS,
        },
      });

      const embeddings = response.embeddings ?? [];
      if (embeddings.length !== texts.length) {
        throw new Error(
          `Expected ${texts.length} embeddings, got ${embeddings.length}`
        );
      }
      return embeddings.map((e) => normalize(e.values ?? []));
    } catch (error) {
      // Free tiers have rate limits: wait and retry
      if (attempt === 4) throw error;
      console.log(`Embedding request failed (attempt ${attempt}), retrying...`);
      await sleep(attempt * 5000);
    }
  }
  throw new Error("Unreachable");
}
