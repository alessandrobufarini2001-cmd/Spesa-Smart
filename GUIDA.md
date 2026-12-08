# SpesaSmart – guida (versione 2, punti 1-5)

## Cosa fa questa versione
1. **Costo totale reale** = spesa + benzina andata/ritorno, con il verdetto "NON CONVIENE, resta dove sei".
2. **Catalogo enorme** da Open Food Facts (anche senza prezzo, "In attesa di prezzo") + ricerca live + marchi Eurospin e delle altre catene. Contatori Totale / Con prezzo / In attesa.
3. **Foto** da Open Food Facts; senza foto compare un badge colorato con la marca; puoi caricare la tua foto.
4. **Aggiornamento automatico notturno** (robot su GitHub) di catalogo, carburanti, volantini, prezzi. In alto: "Ultimo aggiornamento automatico".
5. **Benzina** ufficiale MIMIT per tutta Italia; imposti una volta auto, carburante, km/l; per ogni supermercato vedi km, benzina A/R e totale reale.

(Mappa, carte, login, ricette, avvisi, budget sono già nel codice e funzionano, ma questa guida copre solo ciò che serve ai punti 1-5.)

## Cosa devi fare (una volta sola)
1. Su GitHub, nel repository **Spesa-Smart**: *Add file → Upload files*, trascina TUTTO il contenuto della cartella dello zip (compresa la cartella `.github`; se non la vedi, carica prima `.github/workflows/aggiorna-dati.yml` con *Add file → Create new file* incollandone il testo). Conferma con *Commit*.
2. **Settings → Pages**: Source = *Deploy from a branch*, Branch = *main* / *(root)*.
3. **Settings → Actions → General → Workflow permissions**: *Read and write permissions* → Save.
4. **Chiave gratuita per leggere i volantini**: vai su https://aistudio.google.com/apikey, crea una chiave. Poi su GitHub: **Settings → Secrets and variables → Actions → New repository secret**, nome `GEMINI_API_KEY`, valore la chiave.
5. **Actions → Aggiorna prezzi → Run workflow**. La prima volta scarica il catalogo (può metterci 15-40 minuti). Poi parte da solo ogni notte.
6. Apri l'indirizzo dell'app (https://TUO-NOME.github.io/Spesa-Smart/) e in *Altro → Impostazioni* imposta posizione, auto, km/l, carburante.
7. Controlla in Home i bollini per catena: ✓ verde = volantino letto, ⚠ giallo = non riuscito (passa il dito/tocca per l'errore).

## Aggiungere volantini (config.json)
Ogni blocco in `flyers` è un volantino: `chain`, `pageUrl` (pagina web del volantino), eventuale `areas` (regione) se il volantino è regionale. Per aggiungere Coop, Esselunga, MD, Penny, Carrefour, Aldi… copia un blocco e cambia nome e indirizzo. Gli indirizzi presenti sono tentativi: se in Home vedi ⚠, cerca la pagina giusta del volantino e sostituisci `pageUrl`.

## Login privato (punto 8) – una volta sola, gratis
1. Vai su https://supabase.com, crea un account e un **New project** (nome qualsiasi, scegli la regione Europa, annota la password del database).
2. Nel progetto: **SQL Editor → New query**, incolla tutto il file `supabase/schema.sql` e premi **Run**.
3. **Project Settings → API**: copia *Project URL* e la chiave *anon public*. Su GitHub apri `config.js`, modifica (matita) e incollali tra gli apici: `supabaseUrl` e `supabaseAnonKey`. Commit.
4. **Authentication → Providers → Email**: per iniziare disattiva "Confirm email" (così ci si registra subito), oppure lasciala attiva e gli utenti confermano dall'email.
5. **Authentication → URL Configuration**: in *Site URL* scrivi l'indirizzo dell'app (https://TUO-NOME.github.io/Spesa-Smart/).
6. **Google (facoltativo)**: in Google Cloud Console crea un "OAuth client ID" di tipo Web, come *Authorized redirect URI* metti l'indirizzo che Supabase mostra in Authentication → Providers → Google; incolla Client ID e Secret in Supabase e attiva il provider; poi in `config.js` metti `googleLogin: true`.

Con il login attivo l'app chiede l'accesso a chiunque la apra. Resti collegato finché non premi "Esci" (la spunta "Resta collegato" decide se ricordarti anche dopo aver chiuso il browser). Lista, preferiti, carte, auto e città sono salvati nel tuo account e li vedi solo tu.

## Cose da sapere
- **Mappa**: supermercati da OpenStreetMap, distributori dai dati MIMIT scaricati dal robot. Si guarda una città alla volta (scegli la città o "Usa la mia posizione"); toccando un punto vedi km e benzina andata/ritorno.
- **Avvisi di calo prezzo**: compaiono nell'app quando la apri (Home e Altro → Preferiti), solo per i prodotti con il cuore. Non sono notifiche push sul telefono.
- **Correzioni dei prezzi**: le possono fare tutti gli utenti con account; contano nei calcoli dopo 2 conferme di altri utenti (max 40 al giorno a testa).
- Non ci sono lista condivisa, storico prezzi, grafici né modalità offline, come richiesto.
