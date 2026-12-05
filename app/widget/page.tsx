"use client";

import { useEffect, useRef, useState } from "react";

type ChatMessage = { id: number; role: "user" | "assistant"; content: string };

const GREETING =
  "Hi, I'm the Fernhill Goods assistant. Ask me about shipping, returns, your order, or caring for what you've bought.";

const SUGGESTIONS = [
  "How long does shipping take?",
  "What is your returns policy?",
  "How do I care for my candle?",
];

// Speckled-glaze texture for the header, drawn with plain CSS dots.
const SPECKLE = {
  backgroundImage: [
    "radial-gradient(circle at 12% 30%, #A9C4B4 0 1.5px, transparent 2px)",
    "radial-gradient(circle at 70% 60%, #A9C4B4 0 1px, transparent 1.5px)",
    "radial-gradient(circle at 40% 80%, #DCE8E0 0 1px, transparent 1.5px)",
    "radial-gradient(circle at 88% 20%, #DCE8E0 0 1.5px, transparent 2px)",
  ].join(", "),
  backgroundSize: "97px 61px, 53px 71px, 79px 43px, 131px 89px",
};

export default function WidgetPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 0, role: "assistant", content: GREETING },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [escalated, setEscalated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);

  const nextId = useRef(1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || loading) return;

    setError(null);
    setInput("");
    setMessages((prev) => [...prev, { id: nextId.current++, role: "user", content: message }]);
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, conversationId }),
      });
      if (!response.ok) throw new Error("Request failed");

      const data = await response.json();
      setConversationId(data.conversationId);
      setMessages((prev) => [
        ...prev,
        { id: nextId.current++, role: "assistant", content: data.reply },
      ]);
      if (data.escalated) setEscalated(true);
    } catch {
      setError("That message didn't send. Check your connection and try again.");
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F6F3] p-4 font-[family-name:var(--font-body)] text-[#17202E]">
      <section
        aria-label="Fernhill Goods support chat"
        className="flex h-[680px] max-h-[calc(100vh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-[22px] border border-[#D3DAD4] bg-white shadow-[0_24px_60px_-28px_rgba(23,32,46,0.45)]"
      >
        <header className="bg-[#1E3F8A] px-6 py-5 text-white" style={SPECKLE}>
          <h1 className="font-[family-name:var(--font-display)] text-2xl leading-tight">
            Fernhill Goods
          </h1>
          <p className="mt-1 text-sm text-[#DCE8E0]">
            Ask about orders, shipping, returns or product care.
          </p>
        </header>

        <div
          role="log"
          aria-live="polite"
          className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-5"
        >
          {messages.map((m) => (
            <div
              key={m.id}
              className={
                m.role === "user"
                  ? "max-w-[85%] self-end whitespace-pre-wrap rounded-[18px] rounded-br-[6px] bg-[#1E3F8A] px-4 py-2.5 text-[15px] leading-relaxed text-white"
                  : "max-w-[85%] self-start whitespace-pre-wrap rounded-[18px] rounded-bl-[6px] bg-[#E4EDE7] px-4 py-2.5 text-[15px] leading-relaxed"
              }
            >
              {m.content}
            </div>
          ))}

          {messages.length === 1 && !loading && (
            <div className="flex flex-wrap gap-2 pt-1">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-full border border-[#A9C4B4] bg-white px-3.5 py-1.5 text-sm hover:bg-[#EEF4F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3F8A]"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <div className="self-start rounded-[18px] rounded-bl-[6px] bg-[#E4EDE7] px-4 py-3.5">
              <span className="sr-only">The assistant is typing</span>
              <span aria-hidden className="flex gap-1.5">
                {[0, 150, 300].map((delay) => (
                  <span
                    key={delay}
                    className="h-2 w-2 rounded-full bg-[#5F7A6B] motion-safe:animate-bounce"
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {escalated && (
          <p className="mx-5 mb-3 rounded-xl bg-[#FBEFD9] px-4 py-2.5 text-sm text-[#5B3A0E]">
            A teammate has been notified and will follow up with you.
          </p>
        )}

        {error && (
          <p role="alert" className="mx-5 mb-3 rounded-xl bg-[#FBE4E2] px-4 py-2.5 text-sm text-[#7A1F17]">
            {error}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="flex gap-2 border-t border-[#E3E8E4] p-4"
        >
          <label htmlFor="chat-input" className="sr-only">
            Your question
          </label>
          <input
            id="chat-input"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={1000}
            placeholder="Type your question"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-xl border border-[#C9D2CB] bg-white px-4 py-2.5 text-[15px] placeholder:text-[#7B877F] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1E3F8A]"
          />
          <button
            type="submit"
            disabled={loading || input.trim() === ""}
            className="rounded-xl bg-[#1E3F8A] px-5 py-2.5 text-[15px] font-medium text-white hover:bg-[#183272] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3F8A] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Send
          </button>
        </form>
      </section>
    </main>
  );
}
