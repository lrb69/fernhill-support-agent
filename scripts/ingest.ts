import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { embedTexts } from "../lib/embeddings";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  throw new Error(
    "Supabase keys are missing. Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
}

const supabase = createClient(supabaseUrl, serviceKey);

const MAX_CHUNK_CHARS = 900;
const EMBED_BATCH_SIZE = 10;

type Section = { title: string; body: string };

// Each "# Heading" in the markdown file becomes one document.
function splitIntoSections(markdown: string): Section[] {
  return markdown
    .split(/^# /m)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [title, ...rest] = part.split("\n");
      return { title: title.trim(), body: rest.join("\n").trim() };
    });
}

// Group paragraphs into chunks up to MAX_CHUNK_CHARS.
// Every chunk starts with the document title so it still makes sense on its own.
function chunkSection(section: Section): string[] {
  const paragraphs = section.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (current && current.length + paragraph.length > MAX_CHUNK_CHARS) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current) chunks.push(current);

  return chunks.map((chunk) => `${section.title}\n\n${chunk}`);
}

async function main() {
  const markdown = readFileSync("docs/fernhill-help-center.md", "utf-8");
  const sections = splitIntoSections(markdown);
  console.log(`Found ${sections.length} documents`);

  // Start clean so running this script twice doesn't create duplicates.
  // Chunks are deleted automatically along with their documents.
  const { error: deleteError } = await supabase
    .from("documents")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");
  if (deleteError) throw deleteError;

  let totalChunks = 0;

  for (const section of sections) {
    const { data: doc, error: docError } = await supabase
      .from("documents")
      .insert({ title: section.title })
      .select("id")
      .single();
    if (docError) throw docError;

    const chunks = chunkSection(section);
    const rows: { document_id: string; content: string; position: number; embedding: number[] }[] = [];

    for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
      const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
      const embeddings = await embedTexts(batch, "document");
      batch.forEach((content, j) => {
        rows.push({
          document_id: doc.id,
          content,
          position: i + j,
          embedding: embeddings[j],
        });
      });
    }

    const { error: chunkError } = await supabase.from("chunks").insert(rows);
    if (chunkError) throw chunkError;

    totalChunks += rows.length;
    console.log(`  ${section.title} (${rows.length} chunk${rows.length === 1 ? "" : "s"})`);
  }

  console.log(`Done. Stored ${totalChunks} chunks from ${sections.length} documents.`);
}

main().catch((error) => {
  console.error("Ingest failed:", error);
  process.exit(1);
});
