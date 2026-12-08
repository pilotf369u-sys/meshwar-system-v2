// Isolated candidate. Do not deploy or enable until reviewed and tested.
import { createClient } from 'npm:@supabase/supabase-js@2.49.1';
import { createHandler } from './core.mjs';

Deno.serve(createHandler({ env: (key: string) => Deno.env.get(key), createClient }));
