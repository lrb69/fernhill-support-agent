import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  throw new Error("Supabase keys are missing. Check .env.local");
}

// SERVER ONLY: this client uses the secret key.
// Never import this file from code that runs in the browser.
export const supabaseAdmin = createClient(url, key, {
  auth: { persistSession: false },
});
