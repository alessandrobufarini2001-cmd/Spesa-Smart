# SpesaSmart – guida per metterla online (gratis, senza saper programmare)

Tempo: circa 20 minuti. Non serve installare nulla sul computer: si fa tutto dal browser.

## Cosa hai in questa cartella

| File | A cosa serve |
|---|---|
| `index.html`, `planner.js`, `sw.js`, `manifest.webmanifest`, icone | L'app vera e propria |
| `data/` | I prezzi (volantini, carburante). Si aggiornano da soli |
| `config.json` | **L'unico file che devi modificare**: provincia e volantini da leggere |
| `scripts/` e `.github/` | Il "robot" che ogni mattina aggiorna i dati |

---

## PARTE 1 – Mettere l'app online (10 minuti)

1. Vai su **github.com** e crea un account gratuito (se non l'hai già).
2. In alto a destra clicca **+ → New repository**. Nome: `spesasmart`. Scegli **Public**. Clicca **Create repository**.
3. Nella pagina che si apre clicca **uploading an existing file**.
4. Apri la cartella `spesasmart` sul tuo computer (decomprimi lo zip), **seleziona tutto il contenuto** e trascinalo nella pagina di GitHub.
   - Attenzione: la cartella nascosta `.github` deve essere caricata. Se non la vedi (Mac: premi `Cmd + Maiusc + .`; Windows: Visualizza → Elementi nascosti), vedi il punto 4-bis.
5. In fondo clicca **Commit changes**.
6. Vai in **Settings → Pages**. In "Branch" scegli `main` e cartella `/ (root)`, poi **Save**.
7. Dopo 1–2 minuti in alto compare l'indirizzo della tua app, tipo `https://tuonome.github.io/spesasmart/`. **Quello è il link da dare in giro.**

**4-bis (se `.github` non si carica):** nel repository clicca **Add file → Create new file**, nel nome scrivi esattamente `.github/workflows/aggiorna-dati.yml`, incolla il contenuto del file con lo stesso nome della tua cartella e clicca **Commit changes**.

**Sul telefono:** apri il link con Chrome (Android) → menu ⋮ → *Aggiungi a schermata Home*. Su iPhone: Safari → Condividi → *Aggiungi a Home*. Diventa un'app a tutti gli effetti.

> Costo: zero. GitHub Pages è gratuito. Per i siti pubblici non ci sono limiti pratici di visite per un uso come questo.

---

## PARTE 2 – I carburanti (2 minuti)

Apri `config.json` su GitHub (clicca il file → icona matita) e cambia `"provincia"` con la sigla della tua provincia (es. `"MI"`, `"NA"`, `"TO"`). Ora è impostata su `"RM"`.
Clicca **Commit changes**.

Il prezzo della benzina viene dal Ministero (dati aperti) e si aggiorna ogni giorno da solo.

---

## PARTE 3 – I volantini letti in automatico (10 minuti)

Per leggere i volantini il robot usa l'intelligenza artificiale gratuita di Google (Gemini).

### 3.1 Prendi la chiave gratuita
1. Vai su **aistudio.google.com** ed entra con un account Google.
2. Clicca **Get API key → Create API key**. Copia la chiave (una lunga serie di lettere).

### 3.2 Dai la chiave al robot (in modo segreto)
1. Nel tuo repository GitHub: **Settings → Secrets and variables → Actions → New repository secret**.
2. Nome: `GEMINI_API_KEY` – Valore: la chiave copiata. **Add secret**.

### 3.3 Dì quali volantini leggere
In `config.json`, dentro `"flyers"`, per ogni supermercato della tua città aggiungi un blocco così:

```json
{
  "enabled": true,
  "chain": "Conad",
  "pageUrl": "https://link-della-pagina-del-volantino-del-supermercato",
  "pdfRegex": "\\.pdf"
}
```

- `pageUrl` è la pagina del sito del supermercato dove si scarica il volantino: il robot cerca da solo il link al PDF aggiornato ogni giorno.
- Se invece hai il link diretto al PDF, usa `"pdfUrl": "https://..."`.
- Se il volantino è fatto di immagini, usa `"imageUrls": ["https://.../pag1.jpg", "https://.../pag2.jpg"]`.
- Il PDF deve pesare al massimo 14 MB.

> **Limiti onesti.** Ogni supermercato organizza il suo sito in modo diverso, quindi trovare il link giusto per ciascuno richiede una prova. Il volantino letto dall'AI è molto buono ma non perfetto: ogni tanto sbaglia un prezzo o una data. Se un volantino non si riesce a leggere, il robot tiene i dati precedenti e continua con gli altri. Prima di usare i siti dei supermercati, controlla che le loro condizioni d'uso consentano la lettura automatica. Il piano gratuito di Gemini ha dei limiti giornalieri: con pochi volantini non dovresti avere problemi.

### 3.4 Prova subito
1. Vai nella scheda **Actions** del repository → **Aggiorna prezzi** → **Run workflow**.
2. Dopo qualche minuto vedi una spunta verde. Clicca sull'esecuzione per leggere cosa è successo: ci sono i messaggi in italiano su ogni volantino (`ERRORE …` ti dice cosa è andato storto).
3. Ricarica l'app: i prezzi di esempio spariscono e compaiono quelli veri.

Da quel momento si aggiorna **ogni mattina da solo**.

---

## PARTE 4 – Come si usa

- **Prezzi**: cerca un prodotto, tocca *Confronta* per vedere tutti i supermercati. Il **+** aggiunge un prezzo tuo (resta sul tuo telefono).
- **La mia lista**: scrivi i prodotti che ti servono; per ognuno vedi dove costa meno.
- **Risparmio**: tocca *Calcola*. L'app ti dice se conviene fare tutto in un supermercato o dividerti in 2–3, includendo il costo della benzina.
- **Impostazioni**: imposta la tua posizione (o cerca il tuo indirizzo), il consumo della tua auto (litri per 100 km) e quanti km accetti di fare.

I prezzi che inserisci a mano e la tua lista sono salvati sul tuo telefono e non vengono condivisi con gli altri utenti. Se vuoi un archivio comune a cui tutti possono aggiungere prezzi, serve un passo in più (un database gratuito tipo Supabase): si può aggiungere in un secondo momento.

## Se qualcosa non va

- *L'app dice "Dati di esempio"*: il robot non è ancora riuscito a leggere nessun volantino. Guarda la scheda **Actions**.
- *Non trova i supermercati vicini*: controlla di aver impostato la posizione, oppure inserisci le distanze a mano in Impostazioni.
- *Il robot non parte*: in **Settings → Actions → General** abilita *Read and write permissions*.
