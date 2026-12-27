// Public settings. These values are safe to be public: the anon key only works within the
// security rules set up by supabase/schema.sql. Never put a service_role key or a secret here.
window.BW_CONFIG = {
  supabaseUrl: 'https://zxbbgsfwlgxiarcwukhg.supabase.co',
  supabaseAnonKey: 'PASTE_ANON_KEY_HERE',
  // Stripe Payment Link or other checkout URL. Leave blank until payments are set up.
  checkoutUrl: ''
};
