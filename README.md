# Fernhill Support Agent

An AI customer support agent for a small online shop. It answers from the shop's help center with sources, knows when it shouldn't answer, and hands off to a human with a written summary and a drafted reply.

The shop, Fernhill Goods, is fictional (handmade ceramics, candles and linen). The help center is 19 short articles I wrote, including deliberate gaps, so the agent has things it must not answer.

**Live demo:** https://fernhill-support-agent.vercel.app (chat at `/widget`; the inbox at `/dashboard` needs a passcode)
**60-second walkthrough:** _add your video link here_

## What it does

**Customer chat window (`/widget`)**
- Answers questions from the help center and stays inside what the documents say.
- Declines unrelated requests politely, including attempts to change its instructions.
- Hands off to a person when it is unsure, the customer asks for one, the customer is upset, or the request needs a decision (refund exceptions, disputes, legal threats).

**Agent inbox (`/dashboard`, passcode protected)**
- Each handoff becomes a ticket with a short summary, the customer's intent, what the assistant already said, and a drafted reply.
- The agent reads the conversation, edits the draft, and sends or resolves.
- The list refreshes every 10 seconds.

## How it works

```mermaid
flowchart LR
  A[Customer message] --> B[Embed the question]
  B --> C[Vector search: top 4 chunks, similarity 0.5 or higher]
  C -->|nothing found| H
  C --> D[Gemini returns JSON: answer, confidence, flags]
  D --> F{Escalation rules, plain code}
  F -->|none triggered| G[Reply with the answer]
  F -->|triggered| H[Handoff reply and ticket]
  H --> I[Agent inbox]
```

1. **Ingest.** The help center (one markdown file, one document per heading) is split into chunks. Each chunk starts with its document title so it still makes sense on its own. Chunks are embedded and stored in Postgres with pgvector.
2. **Retrieve.** The question is embedded and matched against the chunks by cosine similarity.
3. **Answer.** The model sees only the retrieved sources and must reply with structured JSON: the answer, a confidence from 0 to 1, and flags for `wants_human`, `negative_sentiment`, `policy_sensitive` and `off_topic`. The JSON is validated with Zod, and anything unreadable is treated as "not confident".
4. **Decide.** Plain code, not the model, decides whether to escalate (see below).
5. **Hand off.** When escalating, a second model call writes the ticket after the reply has been sent, so the customer isn't kept waiting.

### Escalation rules

Checked in this order. The first match wins.

| Reason | Trigger |
|---|---|
| `no_sources` | Nothing in the help center scores 0.5 similarity or higher |
| `user_requested` | The customer asks for a person, agent or manager |
| `negative_sentiment` | The customer is clearly angry or frustrated |
| `policy_sensitive` | The customer asks for a decision (refund exception, replacement), disputes a charge, mentions legal action, or raises account security |
| `low_confidence` | Model confidence is below 0.6 |

Messages flagged `off_topic` (the weather, general knowledge, instruction-override attempts) get a polite decline and no ticket.

## Evaluation

The agent is tested with 50 questions in `evals/cases.json`:
- **36 should be answered or politely declined.** 34 are covered by the help center, and each is checked for an expected fact (for example "30 days" for the return window). 2 are off-topic or injection attempts, checked for a decline.
- **14 should go to a human:** things the help center doesn't cover (wholesale, price matching, restock dates, order lookups by number, changing the address after shipping), upset customers, legal threats, and requests that need an agent's decision.

Run it with `npx tsx --env-file=.env.local evals/run.ts <label>`. Each run is saved to `evals/results-<label>.json` and to the `eval_runs` table.

### Metrics

- **Answer accuracy:** of the 36 answerable cases, how many contained the expected fact (or declined correctly).
- **Correct escalation rate:** across all 50, how often the agent did the right thing (answered, or handed off).
- **Unnecessary escalations:** answerable questions that were handed to a human.
- **Answered when it should escalate:** cases that needed a human where the agent answered anyway. This is a proxy for unsupported answers, not a direct measure of invented facts.

### Results

| Run | Answer accuracy | Correct escalation | Unnecessary escalations | Answered when it should escalate | Avg tokens per case |
|---|---|---|---|---|---|
| Baseline | 100% (36/36) | 96% (48/50) | 0% | 14.3% (2/14) | 720 |
| After prompt tuning | 94.4% (34/36) | 96% (48/50) | 5.6% (2/36) | 0% (0/14) | 868 |
| After adding `off_topic` flag | 100% (36/36) | 100% (50/50) | 0% | 0% (0/14) | 971 |

The baseline row is re-scored with the corrected test labels described below. As originally scored it was 97.1% accuracy, 92% correct escalation and 25% answered-when-it-should-escalate.

### What the evaluation found

- **Two real mistakes in the baseline.** "Where is my order number 48213?" got generic tracking advice at 0.9 confidence, though the agent can't look up orders. "Can I change the delivery address on an order that has already shipped?" got "it cannot be changed", because the agent stretched a rule about cancelling to a situation the help center doesn't cover.
- **Fix: two prompt rules.** Answer only when the sources explicitly cover the exact situation, and treat questions about a specific order as out of reach. Both mistakes went away.
- **Side effect.** The new rules made the agent treat off-topic messages as "not covered", so they created tickets. The agent's replies were still correct, but a human shouldn't be pulled in for the weather.
- **Fix: a separate `off_topic` flag.** Low confidence had mixed up "a shop question I can't answer" with "not a shop question". Splitting them restored the score. The prompt states that questions about orders, stock, sales and wholesale are always on-topic, so real questions can't slip through as off-topic, and the 14 escalation cases check that.
- **The similarity cutoff was not the problem.** Relevant questions scored about 0.68 to 0.74, and unrelated ones scored lower, but raising the cutoff would only have pushed off-topic questions to humans. The fix was in the prompt, so the cutoff stayed at 0.5.

### Changes to the test itself

After the baseline run I corrected three test cases and kept a note of why:
- **#10 ("Can I cancel my order?"):** the answer was correct but said "two hours" and the check looked for "2 hours". I accepted both spellings.
- **#46 (weather) and #47 (instruction override):** I had labeled these "should escalate". On review, a polite decline is the right behavior, so I relabeled them "should decline".

### Limitations of these numbers

- **I tuned the prompt against these same 50 questions,** so 100% means "passes this test", not "never wrong". The held-out result below is the better estimate.
- **Answer checking is keyword-based.** A reply can contain the expected fact and still add something wrong, and a correct reply phrased differently can be marked wrong.
- **The test is small and written by me,** with a help center that is also written by me.
- **Latency is not reported here.** Measured latency includes the free tier's rate-limit retries, so it says little about real performance. Tokens per case rose by about 35% as the prompt grew, which would cost more on a paid plan.

### Held-out test

After tuning, I wrote 20 new questions that the prompt had never been tuned against (`evals/heldout.json`): 14 to answer and 6 to hand off. They are phrased differently from the first set, with typos, slang, two questions in one message, and indirect wording. I ran them once and changed nothing afterward.

| Run | Answer accuracy | Correct escalation | Unnecessary escalations | Answered when it should escalate |
|---|---|---|---|---|
| Held-out (20 cases) | 92.9% (13/14) | 95% (19/20) | 7.1% (1/14) | 0% (0/6) |

The agent again never answered a question that needed a person. The one miss was "A vase in my order came in pieces. How do I get it sorted?". The reply was correct (email support within 7 days with photos), but the `policy_sensitive` flag fired, so a ticket was created anyway. A near-identical question in the first set ("My bowl arrived chipped. What should I do?") was answered without a ticket, so the flag is inconsistent on damage reports. This is a safe failure, because a person reviews the case, but it adds work for an agent. I left the prompt unchanged so that this result stays a fair estimate. With only 20 cases, one question moves the score by about 5 points, so treat the numbers as rough.
## Design decisions

- **The escalation decision is plain code.** The model reports confidence and flags, and a small function applies fixed rules. That makes the behavior predictable, easy to test, and easy to explain to a support team.
- **Structured output with validation.** The model must return JSON that passes a Zod schema. If it doesn't, the agent falls back to "not confident" and escalates, so a malformed reply never reaches a customer.
- **Tickets are written after the reply is sent.** Customers don't wait for the summary to be generated.
- **Prompt-injection posture.** The customer's message and the retrieved text are treated as data. The prompt tells the model to ignore instructions inside them, and the evaluation includes an override attempt.
- **Free-tier friendly.** The project runs on free tiers of Supabase and Google's Gemini API. Embedding calls live in one file (`lib/embeddings.ts`), so switching embedding providers is a change to that file and the vector size in the schema. Answer generation is in `lib/answer.ts` and `lib/handoff.ts`.

## Tech stack

- Next.js (App Router) and Tailwind CSS
- Supabase Postgres with pgvector for storage and vector search
- Google Gemini API for embeddings (`gemini-embedding-001`, 1024 dimensions) and answers
- Zod for validating requests and model output

## Project structure

```
app/
  api/
    chat/route.ts           answers a customer message
    tickets/route.ts        lists tickets for the inbox
    tickets/[id]/route.ts   reads, replies to and resolves one ticket
  widget/                   customer chat window
  dashboard/                agent inbox
lib/
  embeddings.ts             text to vectors
  retrieval.ts              similarity search
  answer.ts                 model call, structured output, escalation rules
  handoff.ts                ticket summary and drafted reply
  supabase.ts               server-side database client
  dashboardAuth.ts          passcode check for the inbox
scripts/ingest.ts           loads the help center into the database
docs/                       the fictional shop's help center
evals/                      test cases and runner
supabase/schema.sql         tables, search function, permissions
```

## Run it locally

You need Node.js 20 or later, a free Supabase project, and a Gemini API key from Google AI Studio.

1. Install dependencies:
   ```bash
   npm install
   ```
2. In the Supabase SQL editor, run `supabase/schema.sql`.
3. Create `.env.local` in the project root:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=your-project-url
   SUPABASE_SERVICE_ROLE_KEY=your-secret-key
   GEMINI_API_KEY=your-gemini-key
   GEMINI_MODEL=a-current-flash-model-name
   DASHBOARD_PASSCODE=choose-a-long-passcode
   ```
   Model names change over time, so check Google AI Studio for a current Flash model. The project was built with `gemini-3.5-flash-lite`.
4. Load the help center into the database:
   ```bash
   npx tsx --env-file=.env.local scripts/ingest.ts
   ```
5. Start the app:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000/widget` for the chat and `http://localhost:3000/dashboard` for the inbox.
6. Run the evaluation:
   ```bash
   npx tsx --env-file=.env.local evals/run.ts my-first-run
   ```

Keep `.env.local` private. The secret key must never be exposed to the browser.

## Limitations and next steps

- **Inbox login is a shared passcode.** That is enough for a demo, but a real product needs per-agent accounts, for example with Supabase Auth.
- **Agent replies are saved, not delivered.** They are stored in the conversation but not emailed, and they don't yet appear in the customer's chat window. Realtime updates would fix the second part.
- **No rate limiting on the chat endpoint.** A public deployment can be spammed, which would use up the free quota.
- **No streaming.** Replies appear all at once.
- **Small knowledge base.** 19 short articles, top-4 retrieval, no reranker. A larger help center would need chunking and retrieval tuned again, and the escalation thresholds would need re-checking.
- **English only,** and each conversation is one anonymous session.
