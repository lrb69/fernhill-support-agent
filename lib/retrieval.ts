import { supabaseAdmin } from "./supabase";
import { embedTexts } from "./embeddings";

// How similar a chunk must be (0 to 1) to count as a match.
// Too low = the bot answers from irrelevant text. Too high = it escalates too often.
// We will tune this later using the eval set.
export const MIN_SIMILARITY = 0.5;
export const TOP_K = 4;

export type RetrievedChunk = {
  id: string;
  document_id: string;
  content: string;
  similarity: number;
  title: string;
};

type MatchRow = {
  id: string;
  document_id: string;
  content: string;
  similarity: number;
};

export async function retrieveChunks(question: string): Promise<RetrievedChunk[]> {
  const [embedding] = await embedTexts([question], "query");

  const { data, error } = await supabaseAdmin.rpc("match_chunks", {
    query_embedding: embedding,
    match_count: TOP_K,
    min_similarity: MIN_SIMILARITY,
  });
  if (error) throw error;

  return ((data ?? []) as MatchRow[]).map((row) => ({
    ...row,
    // Every chunk starts with its document title (added during ingest)
    title: row.content.split("\n")[0],
  }));
}
