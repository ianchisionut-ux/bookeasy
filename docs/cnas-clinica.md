# CNAS în BookEasy

Modulul apare doar în profilul cu tipul stocat `CLINICA`. Funcțiile de mai jos folosesc conturile obișnuite ale clinicii. BookEasy nu cere un certificat sau date de acces SIUI.

## Configurare de către administrator

1. În **CNAS → Configurează serviciile**, completează opțional casa de asigurări și numărul contractului. Aceste informații sunt propuse la crearea scrisorilor medicale noi. Scrisorile existente își păstrează datele.
2. Selectează serviciile active din contract. Pentru fiecare, marchează dacă pacientului i se cere bilet de trimitere. Dacă un serviciu lipsește, verifică în **Setări** dacă este activ și permite programări.
3. Bifează **Activează solicitările CNAS** și salvează doar când cabinetul este pregătit să le gestioneze. Implicit, solicitările sunt oprite. Pentru a le opri din nou, debifează opțiunea și salvează. Solicitările deja înregistrate rămân disponibile.

## Verificarea manuală a unui pacient

În **Pacienți → fișa pacientului → CNAS**, deschide [portalul public CNAS](https://siui.casan.ro/asigurati/). Confirmă identitatea și introdu datele direct în portal. Linkul nu conține date despre pacient. Selectează în BookEasy rezultatul obținut și salvează. Dacă portalul nu oferă un răspuns cert, folosește **Rezultat neconcludent**.

Fișa păstrează ultima verificare introdusă manual, momentul salvării și identificatorul operatorului. Se poate șterge din aceeași filă. Modificarea CNP-ului în fișă șterge verificarea anterioară. Reverifică informațiile când este necesar. O înregistrare anterioară nu certifică statutul actual.

## Programări

- La serviciile activate, pacientul poate alege **Regim privat** sau **Prin CNAS**. Personalul poate înregistra cereri din calendar și din Programări, inclusiv pentru serii.
- În **CNAS → De verificat**, verifică identitatea, documentele, contractul și disponibilitatea. Dacă numele rezervării diferă de cel din fișa asociată numărului de telefon, verificarea este ascunsă și acceptarea este blocată. Clarifică cu pacientul ce fișă trebuie folosită. Nu modifica fișa altei persoane pentru a forța potrivirea.
- Salvează decizia și comunic-o separat pacientului. Decizia este internă. Nu modifică plata, nu anulează programarea și nu trimite o notificare. Mutarea în calendar sau reactivarea programării cere o nouă verificare. La reprogramare prin link, pacientul trebuie să reconfirme opțiunea.
- Verificarea asigurării și acceptarea unei solicitări nu garantează decontarea. Nu există validare automată în SIUI, transmitere de raportări, citire de card sau decontare prin BookEasy.

## Pentru mentenanță

Rulează `npm run prisma:generate` și `npm run test:cnas` cu dependențele proiectului instalate. Testele folosesc date fictive, PostgreSQL în memorie și servicii simulate. Înainte de lansare aplică migrarea aditivă `prisma/migrations/20261227100000_clinic_cnas/migration.sql`. Nu se modifică programările existente și nu se activează automat nicio clinică.
