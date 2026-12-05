import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isAuthorized } from "@/lib/dashboardAuth";

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("tickets")
    .select(
      "id, conversation_id, reason, summary, customer_intent, bot_attempts, suggested_reply, resolved_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Tickets list error:", error);
    return NextResponse.json({ error: "Could not load tickets" }, { status: 500 });
  }

  return NextResponse.json({ tickets: data ?? [] });
}
