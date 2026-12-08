// Impostazioni dell'app (il login e i dati privati usano Supabase, gratuito).
// Segui la GUIDA.md (parte "Login"): copia qui i due valori che ti da Supabase.
// Finche' sono vuoti l'app funziona lo stesso, senza login, con i dati salvati solo su questo telefono.
window.SPESA_CONFIG = {
  supabaseUrl: '',       // es. 'https://abcdefgh.supabase.co'
  supabaseAnonKey: '',   // la chiave "anon public" (lunga). NON mettere mai la "service_role".
  googleLogin: false     // metti true solo dopo aver attivato Google in Supabase (vedi GUIDA.md)
};
