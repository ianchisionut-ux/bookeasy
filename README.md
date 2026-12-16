# BookEasy

Aplicație Next.js pentru programări, rezervări și administrarea afacerilor. Producția rulează pe Cloudflare Workers, cu PostgreSQL în Neon. Fotografiile, documentele, facturile, atașamentele și tutorialele folosesc Cloudflare R2.

## Publicare pe bookeasy.ro

Sursa de producție este [codex/cloudflare-workers](https://github.com/ianchisionut-ux/bookeasy/tree/codex/cloudflare-workers). Înainte de a lucra, actualizează o copie curată a acestei ramuri cu `git pull --ff-only`. Pentru o versiune deja publicată, caută în istoricul ramurii identificatorul Git afișat la **Tag** în Cloudflare. Versiunea recuperată pe 16 decembrie 2026 are și eticheta Git [cloudflare-03fef04](https://github.com/ianchisionut-ux/bookeasy/tree/cloudflare-03fef04).

1. Verifică schimbările și rulează testele, inclusiv `npm run test:deploy`. Un push pe `codex/cloudflare-workers` declanșează publicarea automată prin Workers Builds. Folosește o ramură de lucru separată pentru schimbările neterminate.
2. Înainte de încărcare, Workers Builds verifică sursa locală, ramura, commitul și ultima versiune a ramurii de pe GitHub. Separat, GitHub Actions salvează pentru 30 de zile o arhivă `bookeasy-source-<SHA>` cu suma de control SHA-256 și testează pachetul Preview. Arhiva se creează independent de rezultatul compilării. Istoricul commiturilor rămâne în Git.
3. După încheierea Workers Builds rulează `npm run check:cloudflare` pe o copie curată a ultimului commit. Ai nevoie de o sesiune Wrangler și de istoricul care include versiunea activă. Verificarea citește Cloudflare și GitHub fără a publica. Pentru versiunile fără etichetă Cloudflare caută identificatorul exact al versiunii în verificările oficiale Workers Builds din ultimele opt commituri de pe linia principală a ramurii. Dacă versiunea activă este anterioară, comanda o afișează separat de vârful ramurii.

Doar pentru publicarea manuală a unui commit deja salvat pe GitHub, după încheierea oricărei compilări automate, folosește `npm run deploy:cloudflare`. Scriptul verifică sursa și versiunea activă înainte și după compilare, salvează eticheta de recuperare, păstrează variabilele Worker-ului și confirmă eticheta Git și traficul după publicare. Ai nevoie de drept de scriere a etichetelor.

Dacă apare o diferență, verifică modificările locale, actualizează istoricul Git și regăsește versiunea activă înainte să continui. Evită comenzile manuale de publicare din copii vechi. O publicare directă din consola Cloudflare sau prin API nu trece prin acest script.

## Dezvoltare și verificare

Instalează dependențele cu npm ci, configurează mediul local după .env.example, generează clientul cu npx prisma generate și pornește aplicația cu npm run dev.

- npm run test:core verifică anularea cererilor și webhook-ul Meta cu furnizori și bază de date simulate. Nu trimite mesaje și nu face cereri de rețea.
- npm run test:ipay verifică regulile tranzacțiilor istorice BT iPay.
- npm run build compilează proiectul și verifică tipurile; nici această comandă, nici `npm run build:cloudflare` nu rulează migrări de bază de date. Preview folosește `BOOKEASY_PREVIEW_DATABASE_URL` configurat ca secret al Workerului `bookeasy-preview`; fără el, accesul la baza de date este blocat.
- Înaintea unei publicări care necesită modificări de schemă, rulează separat `npm run migrate:cloudflare` dintr-un mediu controlat, cu `DATABASE_URL` pentru baza Neon de producție și `BOOKEASY_CLOUDFLARE_PRODUCTION_MIGRATION=true` setate explicit doar pentru acea comandă. Nu configura markerul în Workers Builds sau Preview. Comanda se oprește dacă markerul sau baza lipsesc. Nu șterge migrațiile sau istoricul pentru a reveni la o versiune anterioară.

Comenzile vechi de test pentru Fitness și campania de lansare nu sunt incluse în această copie a sursei publicate; nu sunt expuse ca scripturi npm funcționale.

## Fluxuri principale

- Conectare comună pentru clienți și administratori, cu direcționare după tipul contului.
- Înrolare prin signup sau invitație trimisă explicit de Super Admin. Linkul invitației expiră după 24 de ore și se poate retrimite sau revoca. Invitația singură nu creează un cont și nu activează abonamentul.
- În Super Admin, lista Afaceri include datele de contact, căutare, filtre, paginare și actualizare manuală. Codurile promoționale sunt administrate separat; oprirea înscrierilor nu modifică ofertele deja acordate.
- Suportul tehnic folosește conversații cu notificări de necitit și șabloane editabile. Super Admin poate începe o conversație către o afacere aleasă.
- Tutorialele sunt în Ghid de utilizare, cu notificări pentru materialele noi.
- Hărțile încorporate folosesc OpenStreetMap; geocodarea folosește Geoapify.
- Integrarea Facebook/Instagram este separată pentru fiecare afacere. Tokenurile sunt criptate. Utilizatorii trebuie să autorizeze activele profesionale potrivite.
- Categoria FITNESS păstrează spațiul de coaching și PWA pentru clienții invitați. Accesul la date rămâne separat pe afaceri.

## Plăți și compatibilitate

Rezervările noi nu inițiază plăți online. Rutele vechi de checkout răspund cu HTTP 410. Webhook-urile de plată și finalizarea BT iPay rămân pentru tranzacțiile istorice; nu le elimina doar pentru că nu au apeluri din interfață. Facturile și plățile se gestionează explicit în administrare.

Tariful Standard afișat la înscriere este citit din `PlatformPlanPrice`, nu dintr-o valoare fixă în sursă. Codurile promoționale acordă lunile gratuite configurate, de la finalizarea înrolării. Cât timp înscrierea în campanie rămâne activă, afacerea are acces la funcțiile PRO; tariful ulterior poate fi Standard. Ofertele vechi își păstrează condițiile salvate la înscriere. Campania nu debitează și nu emite automat facturi.

## Utilitare operaționale

### Copii de siguranță ale bazei de date

`.github/workflows/neon-backup.yml` rulează zilnic la 02:40 UTC și poate fi pornit manual. Folosește PostgreSQL 18 `pg_dump` în format custom, criptează fișierul local cu cheia publică din `.github/backup-public-key.pem`, apoi încarcă **numai fișierul criptat** ca artifact GitHub Actions pentru 30 de zile. Pentru activare este necesar secretul GitHub `BOOKEASY_BACKUP_DATABASE_URL` cu un rol PostgreSQL doar pentru citire. Un workflow fără acest secret eșuează explicit. Cheia privată nu trebuie publicată în Git sau în Cloudflare și trebuie păstrată separat de copia de lucru.

Restaurarea se verifică într-o bază temporară, niciodată direct în producție: descarcă artifactul, rulează `node scripts/backup-crypto.cjs decrypt <cheie-privată.pem> <copie.dump.enc> <copie.dump>`, verifică arhiva cu `pg_restore --list <copie.dump>`, apoi testează `pg_restore` pe o ramură Neon izolată. `node scripts/test-backup-crypto.cjs` verifică round-trip-ul criptării și respingerea unei copii modificate. Copiile GitHub completează istoricul de restaurare Neon; nu îl înlocuiesc.

lib/customer-merge.ts este folosit de scripts/merge-customers-release.ts și nu este cod mort. Scripturile de migrare și rutele pentru servicii externe nu sunt eliminate pe baza lipsei unei legături în navigare. cloudflare-worker.ts referă un fișier generat numai de build-ul Cloudflare; absența lui din sursa curată este normală.
