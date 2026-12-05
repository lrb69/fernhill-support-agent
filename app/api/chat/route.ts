import { NextResponse, after } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase";
import { retrieveChunks } from "@/lib/retrieval";
import { createOrUpdateTicket } from "@/lib/handoff";
import {
  generateAnswer,
  decideEscalation,
  type BotAnswer,
  type HistoryMessage,
} from "@/lib/answer";

const RequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  conversationId: z.string().uuid().optional(),
});

const HANDOFF_UNSURE =
  "I'm not sure I can answer that accurately, so I'm bringing in a teammate who can help. They'll follow up with you soon.";
const HANDOFF_EXTRA = "\n\nI've also asked a teammate to follow up with you.";

export async function POST(request: Request) {
  const startedAt = Date.now();

  try {
    const parsed = RequestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Send JSON like { \"message\": \"your question\" }" },
        { status: 400 }
      );
    }
    const { message } = parsed.data;
    let conversationId = parsed.data.conversationId;

    // 1. Find or create the conversation
    if (!conversationId) {
      const { data, error } = await supabaseAdmin
        .from("conversations")
        .insert({})
        .select("id")
        .single();
      if (error) throw error;
      conversationId = data.id as string;
    }

    // 2. Load recent history (before saving the new message), then save the user's message
    const { data: recent } = await supabaseAdmin
      .from("messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(6);
    const history = ((recent ?? []) as HistoryMessage[]).reverse();

    const { error: userMsgError } = await supabaseAdmin.from("messages").insert({
      conversation_id: conversationId,
      role: "user",
      content: message,
    });
    if (userMsgError) throw userMsgError;

    // 3. Retrieve matching chunks from the knowledge base
    const chunks = await retrieveChunks(message);

    // 4. Ask the model (skipped when nothing relevant was found: saves a call)
    let result: BotAnswer | null = null;
    let inputTokens = 0;
    let outputTokens = 0;
    if (chunks.length > 0) {
      const generated = await generateAnswer(message, chunks, history);
      result = generated.result;
      inputTokens = generated.inputTokens;
      outputTokens = generated.outputTokens;
    }

    // 5. Decide whether a human should take over
    const reason = decideEscalation(result, chunks.length);

    let reply: string;
    if (reason === null) {
      reply = result!.answer;
    } else if (reason === "no_sources" || reason === "low_confidence") {
      reply = HANDOFF_UNSURE;
    } else {
      reply = (result?.answer ?? "") + HANDOFF_EXTRA;
    }

    const sources = chunks.map((c) => ({
      chunk_id: c.id,
      document_id: c.document_id,
      title: c.title,
      similarity: Number(c.similarity.toFixed(3)),
    }));
    const latencyMs = Date.now() - startedAt;

    // 6. Save the assistant's reply and update the conversation status
    const { error: botMsgError } = await supabaseAdmin.from("messages").insert({
      conversation_id: conversationId,
      role: "assistant",
      content: reply,
      confidence: result ? Number(result.confidence.toFixed(2)) : 0,
      sources,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      latency_ms: latencyMs,
    });
    if (botMsgError) throw botMsgError;

    if (reason !== null) {
      await supabaseAdmin
        .from("conversations")
        .update({ status: "escalated" })
        .eq("id", conversationId);

      // Write the handoff ticket after the reply is sent,
      // so the customer isn't kept waiting for the summary.
      const ticketConversationId: string = conversationId;
      after(async () => {
        try {
          await createOrUpdateTicket(ticketConversationId, reason);
        } catch (ticketError) {
          console.error("Ticket error:", ticketError);
        }
      });
    }

    return NextResponse.json({
      conversationId,
      reply,
      escalated: reason !== null,
      escalationReason: reason,
      confidence: result?.confidence ?? 0,
      sources: sources.map((s) => ({ title: s.title, similarity: s.similarity })),
      latencyMs,
    });
  } catch (error) {
    console.error("Chat error:", error);
    return NextResponse.json(
      { error: "Something went wrong. Check the terminal for details." },
      { status: 500 }
    );
  }
}