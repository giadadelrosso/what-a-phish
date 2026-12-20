# 🎣 What a Phish

Simulatore di phishing a scorrimento: l'utente riceve messaggi (SMS, email, WhatsApp) e li classifica
con uno swipe. **Sinistra = phishing, destra = sicuro.** Se sbaglia, vede subito gli indizi che avrebbe
dovuto notare. Punteggi, account, classifica globale e achievement.

## Avvio (Docker)

```bash
docker compose up --build
# apri http://localhost:8080
```


| Servizio   | Cosa fa                                                              | Porta        |
|------------|----------------------------------------------------------------------|--------------|
| `frontend` | nginx: serve la build di Vite e gira `/api/*` al backend             | 8080 → 80    |
| `mongo`     | MongoDB 7: utenti, classifiche classic/survival                                      | solo interna |
| `backend`  | Express: account, classifica globale (`/api/auth/*`, `/api/score`, `/api/leaderboard?mode=…`, `/api/me`) | solo interna |

Classifica e utenti sono salvati su **MongoDB** (servizio `mongo`, volume `mongo-data`).
La chiave di firma dei login sta nel volume `auth-data` (o in `AUTH_SECRET`).
Per azzerare tutto (anche gli account): `docker compose down -v`.


## Account e classifica

- Si può giocare senza account; per **salvare il punteggio** in classifica serve accedere (pulsante *Accedi*
  in alto a destra, oppure a fine round). Registrazione: username di 3-20 caratteri
  (lettere, numeri, `.`, `-`, `_`) e password di almeno 8.
- L'account conserva **record, numero di round e ultimi 20 punteggi** salvati (pannello *I tuoi punteggi*):
  restano anche quando la classifica globale mostra solo i primi 10 o 100.
- Anche gli **achievement** appartengono all'account. Senza accesso restano visibili solo finché la pagina è aperta; se accedi a fine round, quelli
  sbloccati nel frattempo passano all'account (il server unisce: achievement in unione, contatori al massimo).
- Il nome in classifica è sempre quello dell'account: il server lo ricava dal token di login, non da ciò che
  invia il browser. Per ogni utente conta il **punteggio migliore**.
- Le password sono salvate come hash `scrypt` con salt casuale. Il login restituisce un token firmato
  (HMAC-SHA256, valido 30 giorni) che il frontend tiene in `localStorage` e invia come `Authorization: Bearer`.
- La chiave di firma è `AUTH_SECRET` (vedi `.env.example`); se manca viene creata e salvata nel volume dati.
- Accessi e registrazioni sono limitati a 20 tentativi ogni 10 minuti per IP.
- I nomi già presenti in classifica prima degli account (compresi `CyberMaster` e `PhishBuster`) restano
  riservati e non si possono registrare.

## Come si gioca

- **Round** da 10 messaggi (5 phishing + 5 sicuri, selezionati da `frontend/src/data/messages.js`).
- **Punteggio**: 50 punti per risposta corretta, +10 per ogni risposta di fila (fino a +50). Massimo 850 a round.
  Un errore azzera la serie e mostra il feedback; per proseguire si preme *Continua*.
- **Modalità sopravvivenza** (selettore sopra il mazzo): 3 vite, nessun limite di carte. Ogni errore toglie una
  vita (con le spiegazioni di sempre) e le vite **non si recuperano**: finite quelle, la partita è finita. Il mazzo si
  rimescola quando sta per finire. Ha una **classifica separata** e un record personale a parte.
- **Input**: trascina la carta (oltre ~110 px), usa i pulsanti oppure le frecce ← →.
- **Achievement** (salvati nell'account; senza accesso valgono solo per la sessione): Primo colpo, In fiamme, Occhio di falco, Cacciatore d'élite,
  Round perfetto, Troppo prudente, Veterano, Sopravvissuto e Inarrestabile (15 e 30 messaggi superati in
  sopravvivenza), In classifica.
