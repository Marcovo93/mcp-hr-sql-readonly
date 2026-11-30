# mcp-hr-sql-readonly

Server [MCP](https://modelcontextprotocol.io) per interrogare via SQL, **in sola lettura**, gli ambienti
Zucchetti Infinity HR in SaaS. Funziona con qualunque client MCP (Claude Code, Claude Desktop, LM Studio…).

Usa lo stesso servlet della maschera «Esecuzione SQL» dell'applicazione (`cost_bexecrunsql` / `cost_jrunsql`),
con le credenziali e i permessi dell'utente con cui si fa il login. **Serve un utente con diritti di amministratore**
sull'ambiente, cioè abilitato alla maschera «Esecuzione SQL»: il server non aggira nessun permesso, usa solo una
funzione che l'applicazione già espone a quell'utente.

> **Strumento indipendente per consulenti**, compatibile solo con Zucchetti Infinity HR. Non è un prodotto Zucchetti e non
> è affiliato né approvato da Zucchetti S.p.A.; «Zucchetti» e «Infinity» sono marchi dei rispettivi titolari, citati
> solo per indicare la compatibilità. Licenza: [PolyForm Internal Use 1.0.0](LICENSE): uso libero per l'attività
> interna della propria azienda, **non è ammesso distribuirlo né rivenderlo**.

Il motore è aperto e utilizzabile da subito. Per risposte affidabili sulle domande di tutti i giorni servono query
template verificati sul dominio: disponibili a pagamento o in collaborazione ([contatti](#contatti)).

## Modelli provati

- **Claude Sonnet 5.5** e successivi: provato e funzionante sui task quotidiani, con gli strumenti generici.
- **Claude Opus 5.5** e successivi: provato e funzionante sulle operazioni complesse di pianificazione e migrazione.
- **Modello locale `google/gemma-4-12b`**: provato e funzionante con i query template (sotto); con i soli strumenti
  generici un modello di queste dimensioni sceglie spesso la tabella sbagliata.

## Strumenti

| Tool | Cosa fa |
|---|---|
| `elenco_ambienti` | elenca gli ambienti del registro locale |
| `query` | esegue **una** SELECT e restituisce colonne e righe in JSON compatto (righe come array, spazi finali e colonne sempre vuote tolti; tetti `MCP_HR_SQL_MAX_RIGHE` e `MCP_HR_SQL_MAX_CARATTERI`) |
| `cerca_tabelle` | trova tabelle per parole nel nome della tabella o delle sue colonne, senza le tabelle di altri ambienti dati |
| `descrivi_tabella` | colonne di una tabella (tipo, lunghezza, obbligatorietà) e, con un'azienda, qualche riga di esempio |
| `stato_sessione` | dice se la sessione salvata è ancora valida |
| *query template* | uno strumento per ogni query template del file dell'utente (sotto) |

Gli errori SQL arrivano leggibili e con un suggerimento (tabella o colonna inesistente, codice senza apici); una chiamata
identica ripetuta viene segnalata nella risposta. Sono aiuti pensati per i modelli piccoli e locali.

## Query template: strumenti pronti per i modelli piccoli

> **Query template pronti per Zucchetti Infinity HR.** Il server funziona anche senza, ma con un modello piccolo la differenza
> è netta: con `google/gemma-4-12b` in locale, sulle stesse domande, da 1 a 7 risposte corrette su 7. Pacchetti di
> query template già verificati sugli ambienti reali sono disponibili su licenza o in collaborazione (contatti in fondo).
> Il formato qui sotto serve per caricarle o per scriverne di proprie.

Un modello piccolo sa riempire 2-3 campi ma non sa scegliere la tabella giusta tra migliaia. I query template sono SELECT già
scritte con segnaposto: il modello sceglie lo strumento e mette solo i valori. Stanno in un file dell'utente, fuori dal
repository: `~/.mcp_hr_sql_readonly/query_template.json` (o `MCP_HR_SQL_TEMPLATE`); esempio in `config/query_template.example.json`.

- Segnaposto `{nome}`, senza apici: li mette il server. `{nome:inizio}` aggiunge `%` per le ricerche per iniziale.
- Tipi: `azienda` (6 cifre, mai corretta), `dipendente` (fino a 7 cifre, completata con zeri), `codice`, `testo`,
  `data` (AAAA-MM-GG), `mese` (AAAA-MM), `login` (nome utente esatto, maiuscole comprese). Con `{ "tipo": "codice", "zeri": 2 }` un `3` diventa `03`.
- Al caricamento ogni query template è controllato (nomi, segnaposto, tipi) e la SELECT deve passare lo stesso controllo di
  sola lettura delle query libere; un query template sbagliato viene segnalato su stderr.

## Sicurezza

- **Sola lettura per costruzione**, nel server e non nel client: passa solo una SELECT singola. Sono rifiutati
  scritture, DDL, `EXEC`, `SELECT … INTO`, più statement, commenti e procedure `sp_`/`xp_`. Il controllo
  ignora il testo tra apici, quindi `WHERE DS = 'DELETE'` passa. Sono rifiutate anche le funzioni che in una SELECT
  scrivono o eseguono SQL (es. `query_to_xml`, `dblink`, `nextval` su PostgreSQL) e le stringhe che si possono
  leggere in due modi (`E'...'`, `$$...$$`). Il controllo vale per ogni SQL inviato, anche quello dei query template.
- **Solo https**: `url_hr` e `url_api` devono iniziare con `https://`; i nomi degli ambienti ammettono solo lettere,
  cifre, `_` e `-`.
- **Ambienti dati** (`cpazi`, es. `002`): i nomi tabella si scrivono con il codice dell'ambiente
  (`hrdd_002employee00`). Una tabella con un altro codice fuori dagli apici ferma la query: non si traduce.
- **Niente dati dell'utente nel progetto.** Registro degli ambienti, credenziali e sessioni stanno in
  `~/.mcp_hr_sql_readonly/` (cartella 700, file 600), fuori dal repository: nel progetto ci sono solo esempi.

## Dati personali

Il server gira sul computer di chi lo installa e non invia dati all'autore né a terzi. Chi lo usa è titolare o
responsabile del trattamento dei dati che interroga: in particolare, se si usa un modello AI in cloud, le risposte con
dati personali vengono inviate al fornitore del modello, ed è compito di chi lo usa valutarne la conformità al GDPR.
Con un modello locale i dati restano sul proprio computer.

## Struttura del progetto

```text
mcp-hr-sql-readonly/
├── README.md                     istruzioni: cosa fa, installazione, sicurezza, query template, contatti
├── LICENSE                       PolyForm Internal Use: uso interno libero, niente rivendita
├── package.json                  nome, versione, librerie, comandi (start, test)
├── package-lock.json             versioni esatte delle librerie
├── .env.example                  modello del file credenziali, da copiare nella cartella dell'utente
├── .gitignore                    impedisce di committare .env e node_modules
├── .githooks/
│   └── pre-commit                prima di ogni commit lancia le prove, compreso il controllo anti-dati
│
├── src/                          il motore
│   ├── server.js                 server MCP principale: dà al modello gli strumenti
│   │                             (query, cerca_tabelle, descrivi_tabella, stato_sessione
│   │                             + uno strumento per ogni query template)
│   ├── guard.js                  il controllo di sicurezza: passa solo una SELECT,
│   │                             rifiuta scritture, DDL, EXEC, funzioni pericolose
│   ├── sql.js                    manda la SELECT a «Esecuzione SQL» e legge la risposta;
│   │                             ripete il controllo del guard su ogni query
│   ├── sessione.js               login automatico (browser headless) e sessione salvata
│   ├── ambienti.js               legge registro ambienti e credenziali dalla cartella dell'utente;
│   │                             solo https, nomi ambiente validati
│   ├── schema.js                 ricerca di tabelle e colonne, risultati compattati per i modelli
│   ├── query_template.js         carica e controlla i query template e compone la SELECT
│   │                             con i valori dati dal modello
│   ├── server_api.js             secondo server (in sviluppo): HR API REST, solo GET
│   └── api/
│       ├── catalogo.js           i 13 endpoint in lettura ammessi, con i parametri
│       ├── parametri.js          rifiuta endpoint e parametri fuori catalogo
│       └── client.js             token OAuth2 e chiamate GET
│
├── config/                       esempi da copiare
│   ├── ambienti.example.json     modello del registro ambienti (URL finti)
│   └── query_template.example.json   un esempio di query template con tabelle inventate
│
└── test/                         le prove
    ├── guard, sql, schema, query_template   sicurezza, lettura risultati, ricerche, template
    ├── api_*, ambienti_env       server API (risposte simulate) e configurazione
    └── niente_dati_utente        blocca i commit con ambienti, clienti o parole vietate dell'utente
```

Fuori dal progetto, nella cartella dell'utente (mai nel repository):

```text
~/.mcp_hr_sql_readonly/
├── .env                          credenziali degli ambienti
├── ambienti.json                 registro degli ambienti: URL e codice dati
├── query_template.json           i query template dell'utente
├── sessioni/                     sessioni di login salvate
├── parole_vietate.txt            (facoltativo) parole che il controllo anti-dati deve bloccare
└── eccezioni_ammesse.txt         (facoltativo) testi esatti pubblicabili anche se contengono una parola vietata
```

## Installazione

Serve Node.js 20 o successivo.

```bash
git clone https://github.com/Marcovo93/mcp-hr-sql-readonly.git
cd mcp-hr-sql-readonly
npm install
npx playwright install chromium     # solo se il browser di Playwright non è già installato
mkdir -m 700 -p ~/.mcp_hr_sql_readonly
cp config/ambienti.example.json ~/.mcp_hr_sql_readonly/ambienti.json
cp .env.example ~/.mcp_hr_sql_readonly/.env
chmod 600 ~/.mcp_hr_sql_readonly/ambienti.json ~/.mcp_hr_sql_readonly/.env
```

Compila `~/.mcp_hr_sql_readonly/ambienti.json` (nome, `url_hr` con `/` finale, `cpazi` se diverso da `001`) e nel `.env`
`ZUCCHETTI_USER_<NOME>` / `ZUCCHETTI_PASS_<NOME>`, con `<NOME>` = nome dell'ambiente in maiuscolo.
`ZUCCHETTI_USER` / `ZUCCHETTI_PASS` senza suffisso valgono per gli ambienti senza credenziali proprie.

Il `.env` non è nel repository e non viene creato da solo: se manca, il server lo scrive su stderr all'avvio
e ogni errore di credenziali indica il percorso cercato e il comando `cp` qui sopra. Dopo averlo compilato
va riavviato il client (o il server), perché il `.env` si legge solo all'avvio.

Il login lo fa il server da solo, in un browser headless, la prima volta e quando la sessione scade.

## Configurazione del client

Claude Code:

```bash
claude mcp add hr-sql -- node /percorso/mcp-hr-sql-readonly/src/server.js
```

Claude Desktop / LM Studio (`mcpServers`):

```json
{
  "mcpServers": {
    "hr-sql": {
      "command": "node",
      "args": ["/percorso/mcp-hr-sql-readonly/src/server.js"]
    }
  }
}
```

Variabili facoltative: `MCP_HR_SQL_HOME` (cartella di registro, `.env` e sessioni), `MCP_HR_SQL_CONFIG`
(registro altrove), `MCP_HR_SQL_ENV_FILE` (`.env` altrove), `MCP_HR_SQL_MAX_RIGHE`.

## Secondo server: Zucchetti HR API in sola lettura (in sviluppo)

> 🚧 **In sviluppo, non ancora stabile.** Costruito sulla specifica pubblica 26.03.00: ci stiamo lavorando e il
> collaudo su un ambiente reale è il prossimo passo.

`src/server_api.js` (`mcp-hr-api-readonly`) legge i dati attraverso le API REST ufficiali «ZUCCHETTI HR API»
(specifica 26.03.00), con autenticazione OAuth2 client credentials. Solo GET: le scritture previste dalle API
(timbrature, giustificativi, badge, eventi, turni, Open Data Store) non sono esposte.

| Strumento | Cosa fa |
|---|---|
| `elenco_ambienti` | Ambienti del registro locale |
| `elenco_endpoint` | I 13 endpoint in lettura, con parametri, obbligatori e valori ammessi |
| `api_get` | Chiama un endpoint del catalogo; endpoint e parametri fuori catalogo vengono rifiutati prima di partire |

Prerequisiti sull'ambiente: modulo «ZUCCHETTI HR API» in licenza, portale HR 23.00.00 o successivo, utenza di
servizio con secret generato («HR Autenticazione - Zucchetti HR API»). Le credenziali vanno nel `.env`:
`ZUCCHETTI_API_ID_<NOME>` e `ZUCCHETTI_API_SECRET_<NOME>`. L'indirizzo delle API è `url_hr` + `api`, oppure
`url_api` nel registro se è diverso.

```json
{
  "mcpServers": {
    "hr-api": { "command": "node", "args": ["/percorso/mcp-hr-sql-readonly/src/server_api.js"] }
  }
}
```

Allineamento alla specifica: `MCP_HR_SQL_API_SPEC=/percorso/specifica.json npm test` confronta il catalogo
con il file OpenAPI pubblicato da Zucchetti (senza la variabile il test viene saltato).

## Test

```bash
npm test
```

## Limiti noti

- Il risultato arriva dalla tabella HTML del servlet: i valori sono testo (`3.0` per un intero 3).
- Su un tenant PostgreSQL la sintassi è PostgreSQL (`LIMIT`, non `TOP`).
- Nessuno strumento di scrittura, in nessuno dei due server: è voluto.
- Server API: in sviluppo, non ancora stabile.

## Contatti

Nel progetto c'è solo un esempio di query template. I query template completi, verificati sugli ambienti reali,
sono la parte di lavoro più consistente: sono disponibili a pagamento, oppure possiamo sentirci per una possibile
collaborazione.

**Marco Volpe**

- Email: [marco.volpe@emmecubica.com](mailto:marco.volpe@emmecubica.com)
- LinkedIn: [linkedin.com/in/marco-volpe-059232137](https://www.linkedin.com/in/marco-volpe-059232137)
- GitHub: [github.com/Marcovo93](https://github.com/Marcovo93)
