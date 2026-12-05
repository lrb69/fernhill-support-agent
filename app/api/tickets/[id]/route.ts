import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase";
import { isAuthorized } from "@/lib/dashboardAuth";

type RouteContext = { params: Promise<{ id: string }> };

const ActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reply"), content: z.string().trim().min(1).max(2000) }),
  z.object({ action: z.literal("resolve") }),
]);

// Returns the conversation messages for a ticket
export async function GET(request: Request, { params }: RouteContext) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;

  const { data: ticket, error } = await supabaseAdmin
    .from("tickets")
    .select("id, conversation_id")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Ticket read error:", error);
    return NextResponse.json({ error: "Could not load ticket" }, { status: 500 });
  }
  if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

  const { data: messages, error: messagesError } = await supabaseAdmin
    .from("messages")
    .select("id, role, content, created_at")
    .eq("conversation_id", ticket.conversation_id)
    .order("created_at", { ascending: true });
  if (messagesError) {
    console.error("Messages read error:", messagesError);
    return NextResponse.json({ error: "Could not load messages" }, { status: 500 });
  }

  return NextResponse.json({ messages: messages ?? [] });
}

// Sends the agent's reply and/or resolves the ticket
export async function POST(request: Request, { params }: RouteContext) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;

  const parsed = ActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { data: ticket, error } = await supabaseAdmin
    .from("tickets")
    .select("id, conversation_id")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Ticket read error:", error);
    return NextResponse.json({ error: "Could not load ticket" }, { status: 500 });
  }
  if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

  // 1. If this is a reply, save it into the conversation as an agent message
  if (parsed.data.action === "reply") {
    const { error: messageError } = await supabaseAdmin.from("messages").insert({
      conversation_id: ticket.conversation_id,
      role: "agent",
      content: parsed.data.content,
    });
    if (messageError) {
      console.error("Agent reply error:", messageError);
      return NextResponse.json({ error: "Could not save reply" }, { status: 500 });
    }
  }

  // 2. Mark the ticket and the conversation as resolved
  const { error: ticketError } = await supabaseAdmin
    .from("tickets")
    .update({ resolved_at: new Date().toISOString() })
    .eq("id", id);
  if (ticketError) {
    console.error("Resolve error:", ticketError);
    return NextResponse.json({ error: "Could not resolve ticket" }, { status: 500 });
  }

  await supabaseAdmin
    .from("conversations")
    .update({ status: "resolved" })
    .eq("id", ticket.conversation_id);

  return NextResponse.json({ ok: true });
}
