// Illini Scheduler's backend on Supabase (docs/BACKEND.md). The project URL and the publishable key are public by
// design: the key reads only the public views, such as approved reviews. Posting goes through the API.
export const SUPABASE_URL = "https://gdohyixadwipbmeennlt.supabase.co";
export const PUBLISHABLE_KEY = "sb_publishable_Rv2t1oQS5KR-J7QN5gD1ow_i5fXtz6v";
/** The HTTP API (api/), an Edge Function. */
export const API_URL = `${SUPABASE_URL}/functions/v1/api`;
