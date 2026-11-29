# mcp-zucchetti

Server [MCP](https://modelcontextprotocol.io) per interrogare via SQL, **in sola lettura**, gli ambienti
Zucchetti Infinity HR in SaaS. Funziona con qualunque client MCP (Claude Code, Claude Desktop, LM Studio…).

Usa lo stesso servlet della maschera «Esecuzione SQL» dell'applicazione (`cost_bexecrunsql` / `cost_jrunsql`),
con i permessi dell'utente con cui si fa il login.

## Strumenti

| Tool | Cosa fa |
|---|---|
| `elenco_ambienti` | elenca gli ambienti del registro locale |
| `query` | esegue **una** SELECT e restituisce colonne e righe in JSON (default 500 righe al massimo) |
| `stato_sessione` | dice se la sessione salvata è ancora valida |

## Sicurezza

- **Sola lettura per costruzione**, nel server e non nel client: passa solo una SELECT singola. Sono rifiutati
  scritture, DDL, `EXEC`, `SELECT … INTO`, più statement, commenti e procedure `sp_`/`xp_`. Il controllo
  ignora il testo tra apici, quindi `WHERE DS = 'DELETE'` passa.
- **Ambienti dati** (`cpazi`, es. `002`): i nomi tabella si scrivono con il codice dell'ambiente
  (`hrdd_002employee00`). Una tabella con un altro codice fuori dagli apici ferma la query: non si traduce.
- **Niente dati dell'utente nel progetto.** Registro degli ambienti, credenziali e sessioni stanno in
  `~/.mcp_zucchetti/` (cartella 700, file 600), fuori dal repository: nel progetto ci sono solo esempi.

## Installazione

```bash
npm install
npx playwright install chromium     # solo se il browser di Playwright non è già installato
mkdir -m 700 -p ~/.mcp_zucchetti
cp config/ambienti.example.json ~/.mcp_zucchetti/ambienti.json
cp .env.example ~/.mcp_zucchetti/.env
chmod 600 ~/.mcp_zucchetti/ambienti.json ~/.mcp_zucchetti/.env
```

Compila `~/.mcp_zucchetti/ambienti.json` (nome, `url_hr` con `/` finale, `cpazi` se diverso da `001`) e nel `.env`
`ZUCCHETTI_USER_<NOME>` / `ZUCCHETTI_PASS_<NOME>`, con `<NOME>` = nome dell'ambiente in maiuscolo.
`ZUCCHETTI_USER` / `ZUCCHETTI_PASS` senza suffisso valgono per gli ambienti senza credenziali proprie.

Il login lo fa il server da solo, in un browser headless, la prima volta e quando la sessione scade.

## Configurazione del client

Claude Code:

```bash
claude mcp add zucchetti -- node /percorso/mcp_zucchetti/src/server.js
```

Claude Desktop / LM Studio (`mcpServers`):

```json
{
  "mcpServers": {
    "zucchetti": {
      "command": "node",
      "args": ["/percorso/mcp_zucchetti/src/server.js"]
    }
  }
}
```

Variabili facoltative: `MCP_ZUCCHETTI_HOME` (cartella di registro, `.env` e sessioni), `MCP_ZUCCHETTI_CONFIG`
(registro altrove), `MCP_ZUCCHETTI_ENV_FILE` (`.env` altrove), `MCP_ZUCCHETTI_MAX_RIGHE`.

## Test

```bash
npm test
```

## Limiti noti

- Il risultato arriva dalla tabella HTML del servlet: i valori sono testo (`3.0` per un intero 3).
- Su un tenant PostgreSQL la sintassi è PostgreSQL (`LIMIT`, non `TOP`).
- Nessuno strumento di scrittura: è voluto.
