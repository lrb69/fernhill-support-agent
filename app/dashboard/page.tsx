"use client";

import { useCallback, useEffect, useState } from "react";

type Ticket = {
  id: string;
  conversation_id: string;
  reason: string;
  summary: string;
  customer_intent: string | null;
  bot_attempts: string | null;
  suggested_reply: string | null;
  resolved_at: string | null;
  created_at: string;
};

type Message = {
  id: string;
  role: "user" | "assistant" | "agent";
  content: string;
  created_at: string;
};

type Action = { action: "reply"; content: string } | { action: "resolve" };

const STORAGE_KEY = "dashboard-passcode";

const REASONS: Record<string, string> = {
  low_confidence: "Assistant wasn't sure",
  no_sources: "Not in the help center",
  user_requested: "Customer asked for a person",
  negative_sentiment: "Customer is upset",
  policy_sensitive: "Needs a decision",
};

const SPEAKERS: Record<Message["role"], string> = {
  user: "Customer",
  assistant: "Assistant",
  agent: "You",
};

function formatTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function DashboardPage() {
  const [passcode, setPasscode] = useState<string | null>(null);
  const [gateInput, setGateInput] = useState("");
  const [gateError, setGateError] = useState<string | null>(null);

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [filter, setFilter] = useState<"open" | "resolved">("open");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Restore the passcode for this browser tab
  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) setPasscode(saved);
  }, []);

  const api = useCallback(
    async (path: string, init?: RequestInit) => {
      const response = await fetch(path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          "x-dashboard-key": passcode ?? "",
        },
      });
      if (response.status === 401) {
        sessionStorage.removeItem(STORAGE_KEY);
        setPasscode(null);
        setGateError("That passcode didn't match. Try again.");
        throw new Error("unauthorized");
      }
      if (!response.ok) throw new Error("request failed");
      return response.json();
    },
    [passcode]
  );

  const loadTickets = useCallback(async () => {
    try {
      const data = await api("/api/tickets");
      setTickets(data.tickets);
    } catch {
      // Unauthorized is handled in api(); other failures retry on the next refresh
    }
  }, [api]);

  // Load tickets, then refresh every 10 seconds so new escalations appear
  useEffect(() => {
    if (!passcode) return;
    loadTickets();
    const timer = setInterval(loadTickets, 10000);
    return () => clearInterval(timer);
  }, [passcode, loadTickets]);

  async function selectTicket(ticket: Ticket) {
    setSelectedId(ticket.id);
    setDraft(ticket.suggested_reply ?? "");
    setMessages([]);
    setError(null);
    try {
      const data = await api(`/api/tickets/${ticket.id}`);
      setMessages(data.messages);
    } catch {
      setError("This conversation didn't load. Select the ticket again.");
    }
  }

  async function submit(body: Action) {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/tickets/${selectedId}`, { method: "POST", body: JSON.stringify(body) });
      await loadTickets();
      const data = await api(`/api/tickets/${selectedId}`);
      setMessages(data.messages);
    } catch {
      setError("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const selected = tickets.find((t) => t.id === selectedId) ?? null;
  const openTickets = tickets.filter((t) => !t.resolved_at);
  const resolvedTickets = tickets.filter((t) => t.resolved_at);
  const visible = filter === "open" ? openTickets : resolvedTickets;

  // ---------- Passcode screen ----------
  if (!passcode) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F5F6F3] p-4 font-[family-name:var(--font-body)] text-[#17202E]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!gateInput.trim()) return;
            sessionStorage.setItem(STORAGE_KEY, gateInput.trim());
            setGateError(null);
            setPasscode(gateInput.trim());
          }}
          className="w-full max-w-sm rounded-[22px] border border-[#D3DAD4] bg-white p-7 shadow-[0_24px_60px_-28px_rgba(23,32,46,0.45)]"
        >
          <h1 className="font-[family-name:var(--font-display)] text-2xl">Fernhill inbox</h1>
          <p className="mt-1 text-sm text-[#4B5A52]">Enter the team passcode to see escalated chats.</p>
          <label htmlFor="passcode" className="sr-only">
            Team passcode
          </label>
          <input
            id="passcode"
            type="password"
            value={gateInput}
            onChange={(e) => setGateInput(e.target.value)}
            placeholder="Team passcode"
            className="mt-5 w-full rounded-xl border border-[#C9D2CB] px-4 py-2.5 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1E3F8A]"
          />
          {gateError && (
            <p role="alert" className="mt-3 text-sm text-[#7A1F17]">
              {gateError}
            </p>
          )}
          <button
            type="submit"
            className="mt-4 w-full rounded-xl bg-[#1E3F8A] px-5 py-2.5 text-[15px] font-medium text-white hover:bg-[#183272] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3F8A]"
          >
            Open inbox
          </button>
        </form>
      </main>
    );
  }

  // ---------- Inbox ----------
  return (
    <main className="grid h-screen grid-cols-1 bg-[#F5F6F3] font-[family-name:var(--font-body)] text-[#17202E] md:grid-cols-[340px_1fr]">
      {/* Ticket list */}
      <aside
        className={`${selected ? "hidden md:flex" : "flex"} min-h-0 flex-col border-r border-[#D3DAD4] bg-white`}
      >
        <div className="bg-[#1E3F8A] px-5 py-4 text-white">
          <h1 className="font-[family-name:var(--font-display)] text-xl">Fernhill inbox</h1>
          <p className="text-sm text-[#DCE8E0]">
            {openTickets.length} open, {resolvedTickets.length} resolved
          </p>
        </div>

        <div className="flex gap-2 border-b border-[#E3E8E4] p-3">
          {(["open", "resolved"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              aria-pressed={filter === tab}
              className={`rounded-full px-4 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3F8A] ${
                filter === tab ? "bg-[#1E3F8A] text-white" : "border border-[#C9D2CB] hover:bg-[#EEF4F0]"
              }`}
            >
              {tab === "open" ? "Open" : "Resolved"}
            </button>
          ))}
        </div>

        <ul className="flex-1 overflow-y-auto">
          {visible.length === 0 && (
            <li className="p-5 text-sm text-[#4B5A52]">
              {filter === "open"
                ? "No open tickets. When the assistant hands off a chat, it appears here."
                : "Nothing resolved yet."}
            </li>
          )}
          {visible.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => selectTicket(t)}
                className={`w-full border-b border-[#EEF1EE] px-5 py-3.5 text-left hover:bg-[#F3F7F4] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1E3F8A] ${
                  t.id === selectedId ? "bg-[#E4EDE7]" : ""
                }`}
              >
                <span className="block font-medium">{t.customer_intent || "Needs review"}</span>
                <span className="mt-0.5 block text-sm text-[#4B5A52]">
                  {REASONS[t.reason] ?? t.reason}
                </span>
                <span className="mt-1 block text-xs text-[#6B7A71]">{formatTime(t.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* Ticket detail */}
      <section className={`${selected ? "flex" : "hidden md:flex"} min-h-0 flex-col overflow-y-auto`}>
        {!selected ? (
          <div className="m-auto max-w-xs p-6 text-center text-[#4B5A52]">
            Choose a ticket to read the conversation and edit the drafted reply.
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-6 p-6">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="text-sm text-[#1E3F8A] underline md:hidden"
            >
              Back to the list
            </button>

            <div>
              <h2 className="font-[family-name:var(--font-display)] text-2xl">
                {selected.customer_intent || "Needs review"}
              </h2>
              <p className="mt-1 text-sm text-[#4B5A52]">
                {REASONS[selected.reason] ?? selected.reason}, {formatTime(selected.created_at)}
                {selected.resolved_at && `. Resolved ${formatTime(selected.resolved_at)}`}
              </p>
            </div>

            <div className="space-y-4 rounded-2xl bg-white p-5 text-[15px] leading-relaxed">
              <div>
                <h3 className="font-semibold">Summary</h3>
                <p className="mt-1">{selected.summary}</p>
              </div>
              {selected.bot_attempts && (
                <div>
                  <h3 className="font-semibold">What the assistant already told them</h3>
                  <p className="mt-1">{selected.bot_attempts}</p>
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 font-semibold">Conversation</h3>
              <div className="flex flex-col gap-2.5">
                {messages.length === 0 && <p className="text-sm text-[#4B5A52]">Loading messages</p>}
                {messages.map((m) => (
                  <div key={m.id} className={m.role === "user" ? "self-start" : "self-end"}>
                    <p className={`mb-0.5 text-xs text-[#6B7A71] ${m.role === "user" ? "" : "text-right"}`}>
                      {SPEAKERS[m.role]}, {formatTime(m.created_at)}
                    </p>
                    <p
                      className={`max-w-[34rem] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${
                        m.role === "user"
                          ? "bg-white"
                          : m.role === "agent"
                            ? "bg-[#1E3F8A] text-white"
                            : "bg-[#E4EDE7]"
                      }`}
                    >
                      {m.content}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {selected.resolved_at ? (
              <p className="rounded-xl bg-[#E4EDE7] px-4 py-3 text-sm">This ticket is resolved.</p>
            ) : (
              <div>
                <label htmlFor="reply" className="mb-2 block font-semibold">
                  Your reply
                </label>
                <textarea
                  id="reply"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={9}
                  maxLength={2000}
                  className="w-full rounded-xl border border-[#C9D2CB] bg-white px-4 py-3 text-[15px] leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1E3F8A]"
                />
                <p className="mt-1.5 text-sm text-[#4B5A52]">
                  The assistant drafted this. Edit it before you send. In this demo the reply is saved
                  to the conversation; a live store would also email it to the customer.
                </p>

                {error && (
                  <p role="alert" className="mt-3 rounded-xl bg-[#FBE4E2] px-4 py-2.5 text-sm text-[#7A1F17]">
                    {error}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busy || draft.trim() === ""}
                    onClick={() => submit({ action: "reply", content: draft })}
                    className="rounded-xl bg-[#1E3F8A] px-5 py-2.5 text-[15px] font-medium text-white hover:bg-[#183272] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3F8A] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Send reply and resolve
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => submit({ action: "resolve" })}
                    className="rounded-xl border border-[#C9D2CB] bg-white px-5 py-2.5 text-[15px] hover:bg-[#EEF4F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3F8A] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Resolve without replying
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
