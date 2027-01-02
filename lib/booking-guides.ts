import type { PublicCategory } from './business-categories'

const JANUARY_GUIDE = '2027-01-02'
export const GUIDE_UPDATED = JANUARY_GUIDE

export function guideDates(category: PublicCategory) {
  const { published, updated } = BOOKING_GUIDES[category]
  return { published: published ?? '2026-12-19', updated: updated ?? published ?? '2026-12-28' }
}

export type BookingGuide = {
  published?: string
  updated?: string
  title: string
  intro: string
  example: string
  questions: [string, string, string]
}

export const BOOKING_GUIDES: Record<PublicCategory, BookingGuide> = {
  HOTEL: {
    published: JANUARY_GUIDE,
    title: 'Cum alegi camera de hotel pentru o sosire târzie?',
    intro: 'Spune recepției în ce seară pornești la drum, la ce oră estimezi că ajungi și câte persoane călătoresc. Cere confirmarea camerei și a prețului pentru întregul sejur.',
    example: 'Dacă ajungi sâmbătă la 01:00 și vrei să intri imediat în cameră, întreabă despre noaptea de vineri spre sâmbătă. Verifică dacă recepția este deschisă și până când îți păstrează camera.',
    questions: ['Cum pot intra în cameră după miezul nopții?', 'Ce tipuri de paturi sunt disponibile pentru grupul nostru?', 'Cât costă întregul sejur cu mic dejun și parcare?'],
  },
  PENSIUNE: {
    published: JANUARY_GUIDE,
    title: 'Ce întrebi când mergi cu familia la pensiune?',
    intro: 'Menționează câți adulți și copii vin și ce vârste au copiii. Întreabă gazda cum sunt împărțite camerele și ce mese poate pregăti în perioada aleasă.',
    example: 'Pentru doi adulți și un copil de șase ani, cere o ofertă pentru o cameră cu pat suplimentar și una pentru un apartament. Compară costul total cu aceleași mese incluse.',
    questions: ['Ce camere au baie proprie și loc pentru un pat suplimentar?', 'Ce mese pot fi incluse pentru copii?', 'Există o bucătărie sau un frigider la dispoziția oaspeților?'],
  },
  CABANA: {
    published: JANUARY_GUIDE,
    title: 'Cum organizezi un weekend la cabană pentru un grup?',
    intro: 'Trimite gazdei datele de sosire și plecare și numărul de persoane care rămân peste noapte. Verifică dacă închiriezi cabana integral și cum ajungi de la parcare până la intrare.',
    example: 'Pentru opt prieteni care sosesc cu trei mașini, cere configurația paturilor din fiecare dormitor și numărul de locuri de parcare. Dacă unii ajung mai târziu, stabiliți cum primesc cheia.',
    questions: ['Cabana și curtea sunt rezervate integral grupului nostru?', 'Cum se ajunge la cabană cu mașina în perioada aleasă?', 'Ce costuri suplimentare există pentru încălzire, lemne sau ciubăr?'],
  },
  VILA: {
    published: JANUARY_GUIDE,
    title: 'Cum verifici dacă o vilă se potrivește mai multor familii?',
    intro: 'Descrie cum vrei să împărțiți camerele. Cere gazdei detalii despre dormitoarele separate, băile disponibile și spațiile pe care le împărțiți cu alți oaspeți.',
    example: 'Dacă vin trei familii, întreabă dacă fiecare are un dormitor cu acces separat. Pentru o zi petrecută în curte, verifică dacă terasa este inclusă și dacă are loc pentru toată lumea la masă.',
    questions: ['Câte dormitoare au intrare separată și baie proprie?', 'Avem acces exclusiv la curte, terasă și bucătărie?', 'Ce avans este necesar și în ce condiții se poate modifica perioada?'],
  },
  APARTAMENT: {
    published: JANUARY_GUIDE,
    title: 'Ce verifici înainte să alegi un apartament în regim hotelier?',
    intro: 'Spune gazdei perioada, numărul de oaspeți și ora aproximativă a sosirii. Întreabă cum primești cheia și cere suma totală, inclusiv curățenia și eventualele taxe de parcare.',
    example: 'Pentru patru persoane care stau două nopți, verifică dacă al doilea loc de dormit este într-un dormitor separat sau pe canapeaua din living. Dacă lucrezi de acolo, cere detalii despre birou și conexiunea la internet.',
    questions: ['Cum se face accesul dacă ajungem seara târziu?', 'Câte paturi și câte dormitoare separate are apartamentul?', 'Ce include prețul total și ce garanție se solicită?'],
  },
  SALON: {
    title: 'Cum potrivești coafura și machiajul în ziua unui eveniment?',
    intro: 'Pornește de la ora la care trebuie să pleci din salon. Scade pe rând timpul pentru îmbrăcat, fiecare serviciu și deplasarea dintre locații. Verifică dacă lucrează două persoane sau aceeași persoană pentru ambele servicii.',
    example: 'Ai fotografii la 14:00, drumul durează 25 de minute și ai nevoie de 20 de minute pentru îmbrăcat. Trebuie să termini la 13:15. Dacă ai rezervat 60 de minute pentru machiaj și 75 pentru păr, ultima oră de început este 11:00, înainte de a adăuga o marjă pentru întârzieri.',
    questions: ['Pot face machiajul și coafura în aceeași locație?', 'În ce ordine recomandați să rezerv cele două servicii?', 'Cât timp să las între ele pentru schimbarea postului de lucru?'],
  },
  COAFURA_FRIZERIE: {
    title: 'Tuns, spălat sau coafat? Cum alegi intervalul potrivit',
    intro: 'Compară ce primești la final. Un tuns de întreținere, o schimbare de formă și o coafură de ocazie pot avea durate diferite chiar la aceeași lungime a părului. Uită-te dacă spălatul și aranjarea apar separat în lista salonului.',
    example: 'Vrei să treci de la păr lung la bob și ai găsit un interval scurt pentru tuns vârfuri. Spune până unde ajunge părul acum și arată forma dorită înainte să alegi ora. Cere durata până la plecarea din salon, inclusiv uscarea și finisarea.',
    questions: ['Ce opțiune aleg pentru o schimbare de tunsoare?', 'Spălatul și uscarea sunt incluse în preț?', 'Cum pot să vă arăt modelul înainte de programare?'],
  },
  NAILS: {
    title: 'Întreținere, îndepărtare sau construcție la manichiură?',
    intro: 'Începe cu ce ai pe unghii acum. Dacă ai material aplicat, spune ce tip este, dacă știi, și dacă vrei să păstrezi lungimea. Unele liste separă îndepărtarea și reparațiile de aplicarea noului model.',
    example: 'Ai o manichiură făcută la alt salon, două unghii rupte și vrei un model pictat pe patru unghii. Pentru o estimare utilă precizează toate cele trei detalii. Un interval pentru o culoare simplă poate fi prea scurt chiar dacă prețul de bază pare potrivit.',
    questions: ['Acceptați întreținere pentru o lucrare făcută în alt salon?', 'Cum rezerv și timp pentru îndepărtare sau reparații?', 'Modelul se taxează pe unghie sau pentru întregul set?'],
  },
  COSMETICA: {
    updated: JANUARY_GUIDE,
    title: 'Ce include o ședință de cosmetică facială?',
    intro: 'Întreabă ce etape include fiecare serviciu de îngrijire a tenului, cât durează și ce opțiuni poți adăuga în aceeași vizită.',
    example: 'Ai găsit două ședințe de câte o oră. Prima include un masaj facial, iar la a doua se rezervă separat. Înainte de a alege, compară durata și costul cu aceleași etape incluse.',
    questions: ['Ce etape sunt incluse în ședința de cosmetică?', 'Cât timp să rezerv pentru prima vizită?', 'Ce opțiuni se plătesc separat și cum le rezerv?'],
  },
  LASHES: {
    published: JANUARY_GUIDE,
    title: 'Cum alegi între un set nou de gene, întreținere și laminare?',
    intro: 'Spune dacă porți deja extensii și ce efect îți dorești. Tehniciana îți poate indica serviciul potrivit și timpul necesar, inclusiv pentru îndepărtarea unui set anterior.',
    example: 'Ai extensii aplicate în alt salon și vrei o întreținere. Menționează data ultimei aplicări și întreabă dacă salonul lucrează pe setul existent sau dacă trebuie să rezervi un set nou.',
    questions: ['Ce serviciu să aleg pentru efectul dorit?', 'Faceți întreținere și pentru extensii aplicate în alt salon?', 'Îndepărtarea setului anterior este inclusă în timp și în preț?'],
  },
  MAKE_UP: {
    published: JANUARY_GUIDE,
    title: 'La ce oră rezervi machiajul pentru un eveniment?',
    intro: 'Pornește de la ora la care trebuie să fii gata. Scade din ea drumul, timpul pentru îmbrăcat și durata machiajului. Verifică dacă artistul lucrează în salon sau se deplasează la tine.',
    example: 'Fotografiile încep la 15:00. Ai nevoie de 30 de minute pentru drum, 20 pentru îmbrăcat și 70 pentru machiaj. Începe cel târziu la 13:00 sau mai devreme dacă vrei o marjă pentru retușuri.',
    questions: ['Cât durează machiajul pentru evenimentul meu?', 'Pot rezerva o probă și cât costă?', 'Ce include tariful și cât ar costa deplasarea la locație?'],
  },
  EPILARE: {
    title: 'Ce zone sunt incluse într-o rezervare pentru epilare?',
    intro: 'Citește lista pe zone și verifică limitele fiecăreia. Pentru mai multe zone la aceeași vizită, compară pachetul cu suma serviciilor individuale și cere durata totală înainte să alegi ora.',
    example: 'Dacă alegi gambe și brațe, întreabă dacă denumirea „brațe” include antebrațul și partea superioară. Când formularul acceptă un singur serviciu, cere varianta combinată înainte să ocupi două intervale separate.',
    questions: ['Cum definiți zona completă și zona parțială?', 'Pot include două zone în aceeași programare?', 'Tariful afișat este pentru o vizită sau pentru un pachet?'],
  },
  MASAJ: {
    title: 'Cât timp să rezervi pentru o vizită la masaj?',
    intro: 'Întreabă ce acoperă durata din listă. Sosirea, discuția cu terapeutul, schimbarea ținutei și accesul la vestiar pot cere timp în plus. Pentru o vizită în doi verifică și câte posturi sunt disponibile simultan.',
    example: 'Pentru două persoane care au liber între 17:00 și 18:30, două ședințe consecutive de 50 de minute depășesc intervalul. Caută o opțiune pentru cuplu sau confirmă două locuri la aceeași oră înainte de rezervare.',
    questions: ['Câte minute durează masajul propriu-zis?', 'Cu cât timp înainte este bine să ajung?', 'Se pot rezerva două locuri simultan?'],
  },
  FITNESS: {
    title: 'Prima clasă de fitness sau antrenament individual?',
    intro: 'Dacă vrei o clasă de grup, verifică nivelul și numărul de locuri pe care le acoperă o rezervare. Pentru o întâlnire individuală întreabă dacă trebuie plătit separat accesul în sală.',
    example: 'O clasă începe la 18:00. Tu ajungi la recepție la 17:55 și trebuie să activezi un abonament, să găsești vestiarul și să schimbi încălțămintea. Cere ora recomandată de sosire pentru prima vizită, mai ales dacă accesul se închide la începerea clasei.',
    questions: ['Aveți o clasă potrivită pentru prima vizită?', 'Intrarea în sală este inclusă în tariful antrenorului?', 'Cum eliberez locul dacă nu mai pot participa?'],
  },
  NUTRITIE_WELLNESS: {
    title: 'Ce primești după prima întâlnire de nutriție?',
    intro: 'Separă timpul de discuție de lucrul pe care specialistul îl face ulterior. Verifică dacă oferta acoperă doar întâlnirea inițială, materialele ulterioare sau și o discuție de urmărire.',
    example: 'Vrei o întâlnire online și un document scris. Înainte de a alege un pachet lunar, află când primești materialele și dacă poți rezerva separat o discuție pentru clarificări. Cere canalul indicat de specialist pentru orice document personal.',
    questions: ['Ce materiale primesc după prima întâlnire și când?', 'Cum primesc invitația pentru sesiunea online?', 'Câte întâlniri de urmărire include oferta?'],
  },
  ESTETICA_REMODELARE: {
    title: 'Cum verifici calendarul unui pachet de ședințe?',
    intro: 'Compară numărul de vizite cu perioada în care le poți folosi. Cere data de la care curge valabilitatea și verifică dacă există intervale compatibile cu programul tău pentru întreaga perioadă.',
    example: 'Poți ajunge doar joi după ora 18:00 și vei lipsi două săptămâni din oraș. Numără zilele de joi rămase până la expirarea pachetului și cere recepției să verifice locurile înainte să cumperi.',
    questions: ['Când începe valabilitatea pachetului?', 'O rezervare acoperă toate zonele din ofertă?', 'Cum procedez dacă trebuie să mut o ședință spre finalul perioadei?'],
  },
  TATUAJE_PIERCING: {
    title: 'Cum descrii proiectul înainte să rezervi la studio?',
    intro: 'Pentru un tatuaj, dă o dimensiune în centimetri, zona și stilul dorit. Pentru piercing, verifică dacă alegerea bijuteriei se face la studio și dacă prețul acesteia se adaugă la manoperă.',
    example: '„Un desen mic” poate fi un simbol de 2 cm sau o ilustrație detaliată de 8 cm. Pune o riglă lângă schiță și precizează dacă vrei doar contur sau și culoare. Întreabă dacă prima programare este rezervată discuției despre proiect.',
    questions: ['Cum trimit referințele și dimensiunea proiectului?', 'Ce include prețul estimat de studio?', 'Cum se aplică avansul dacă proiectul necesită mai multe întâlniri?'],
  },
  MEDICAL_ESTETIC: {
    title: 'Ce fel de vizită rezervi la un cabinet de estetică?',
    intro: 'Caută în listă consultația inițială, controlul și procedura ca servicii distincte. Dacă este prima vizită, cere recepției să confirme ce tip de interval îți trebuie și ce cost are discuția cu specialistul.',
    example: 'Ai găsit un loc de 15 minute etichetat „control” și un loc pentru consultație săptămâna viitoare. Întreabă pentru cine este rezervat controlul înainte să ocupi locul mai apropiat. Lasă detaliile medicale pentru conversația privată cu specialistul.',
    questions: ['Cum este denumită prima consultație în lista de servicii?', 'La ce sediu are loc întâlnirea cu specialistul?', 'Consultația are tarif separat și cât timp să aloc vizitei?'],
  },
  SPORT_BAZE: {
    title: 'Cât costă o oră de teren pentru fiecare jucător?',
    intro: 'Verifică dacă prețul este pentru întregul teren sau pentru fiecare participant. Adaugă separat iluminatul, închirierea echipamentului și orice cost fix al grupului înainte să împarți suma.',
    example: 'Pentru un teren de 120 lei pe oră, 90 de minute ar costa 180 lei dacă baza facturează la jumătate de oră. Cu încă 20 lei pentru nocturnă, patru jucători ar plăti câte 50 lei. Dacă baza vinde doar ore întregi, cere prețul pentru două ore.',
    questions: ['Tariful acoperă tot terenul și câți jucători pot participa?', 'Se poate rezerva o oră și jumătate?', 'Ce se întâmplă cu rezervarea dacă plouă?'],
  },
  CURSURI: {
    title: 'Înscriere la un atelier sau la o serie de cursuri?',
    intro: 'Caută data de început, ritmul întâlnirilor și data ultimei sesiuni. O singură dată în calendar poate fi prima întâlnire dintr-o serie. Cere programul complet și lista materialelor înainte să alegi grupa.',
    example: 'La un atelier de ceramică, modelarea și glazurarea pot fi programate în zile diferite. Dacă participi doar în weekend, verifică și a doua întâlnire, apoi întreabă când îți ridici obiectul și cine îl poate prelua în locul tău.',
    questions: ['O rezervare îmi păstrează locul la toată seria?', 'Ce materiale aduc eu și ce este inclus în taxă?', 'Cum pot recupera o întâlnire la care lipsesc?'],
  },
  LOC_JOACA: {
    title: 'Cum rezervi pentru mai mulți copii la un loc de joacă?',
    intro: 'Verifică unitatea de rezervare. O sesiune poate însemna un loc pentru un copil, intrare pentru un grup sau acces exclusiv la spațiu. Pentru o aniversare, caută intervalul dedicat petrecerilor și cere capacitatea pentru copii și adulți separat.',
    example: 'Trei copii vor două sesiuni consecutive de 30 de minute. Dacă tariful este individual pe sesiune, ai nevoie de șase intrări, câte trei la fiecare oră de start. Confirmă că toți au loc în ambele intervale înainte să rezervi primul.',
    questions: ['Cum rezerv simultan pentru mai mulți copii?', 'Există grupe de vârstă sau intervale separate?', 'Adulții însoțitori au nevoie de bilet ori de rezervare?'],
  },
  ACCES_CLUB: {
    title: 'Ce acoperă o rezervare de acces la club?',
    intro: 'Separă ora de intrare de durata șederii. Verifică dacă rezervarea asigură intrarea unei persoane, a întregului grup sau păstrarea unei mese până la o anumită oră.',
    example: 'Ajungeți în două grupuri la o diferență de 40 de minute. Înainte de a face două rezervări, întreabă dacă organizatorul poate păstra locurile pe același nume și ce confirmare prezintă persoanele care vin mai târziu.',
    questions: ['Câte persoane pot intra pe o singură rezervare?', 'Până când se păstrează locurile dacă întârziem?', 'Ce costuri sunt incluse la intrare și ce achităm separat?'],
  },
  CLINICA: {
    title: 'Cum alegi specialitatea, sediul și tipul de programare?',
    intro: 'Verifică dacă specialistul consultă la mai multe sedii și dacă programul diferă în funcție de tipul vizitei. Când te interesează o programare prin CNAS, confirmă direct cu recepția serviciul, locurile și documentele necesare.',
    example: 'Ai găsit loc la medicul căutat, însă ora apare în lista consultațiilor cu plată. Verifică separat dacă există un interval prin CNAS la același sediu. Păstrează confirmarea cu adresa exactă. Nu include CNP sau documente medicale într-un mesaj general.',
    questions: ['La ce sediu și la ce recepție trebuie să mă prezint?', 'Aveți locuri prin CNAS pentru serviciul ales?', 'Ce documente aduc și cu cât timp înainte să ajung?'],
  },
  PSIHOLOGIE: {
    title: 'Prima întâlnire la cabinet sau online?',
    intro: 'Compară opțiunile după felul în care poți participa. Pentru o întâlnire online rezervă un spațiu liniștit pentru întreaga durată. Pentru cabinet verifică intrarea în clădire și ora la care poți intra în sala de așteptare.',
    example: 'Ai o fereastră liberă în pauza de prânz, dar biroul este comun. Verifică din timp dacă ai o cameră disponibilă sau dacă este mai practic să alegi cabinetul după serviciu. Pentru întrebările de programare sunt suficiente detaliile logistice.',
    questions: ['Prima întâlnire are o durată diferită de următoarele?', 'Cum primesc linkul dacă aleg o întâlnire online?', 'Pot alterna ședințele online cu vizitele la cabinet?'],
  },
  KINETOTERAPIE: {
    title: 'Cum organizezi vizitele repetate la kinetoterapie?',
    intro: 'Întreabă dacă prima evaluare și ședințele următoare au intervale distincte. Pentru vizite repetate contează sediul, accesul în clădire, timpul pentru schimbare și disponibilitatea aceluiași specialist.',
    example: 'Ai nevoie de transport la întoarcere. Pentru o programare de 45 de minute la 10:00, cere centrului ora estimată la care poți fi preluat de la ieșire. Verifică accesul până la sala de lucru, inclusiv de la parcare.',
    questions: ['Cum aleg intervalul pentru prima evaluare?', 'Există acces fără trepte până în sala de lucru?', 'Pot stabili mai multe vizite la același specialist?'],
  },
  LOGOPEDIE: {
    title: 'Cine participă la prima întâlnire de logopedie?',
    intro: 'Întreabă cabinetul cum este împărțit timpul între discuția cu însoțitorul și întâlnirea cu copilul. Verifică dacă prima vizită are o opțiune proprie în calendar și cine rămâne în cabinet.',
    example: 'Copilul termină cursurile la ora 13:00, iar drumul durează 25 de minute. Un loc la 13:30 lasă doar cinci minute pentru ieșirea din școală și găsirea cabinetului. Înainte de a fixa un interval săptămânal, parcurge traseul la ora respectivă.',
    questions: ['Ce tip de vizită aleg la prima programare?', 'Este nevoie ca un părinte să fie prezent pe toată durata?', 'Cum stabilim o oră recurentă după prima întâlnire?'],
  },
  VETERINAR: {
    title: 'Cum programezi două animale la același cabinet?',
    intro: 'Întreabă dacă programările se fac per animal și dacă medicul primește ambele specii la același sediu. Verifică dinainte accesul cu transportorul și locul în care aștepți cu al doilea animal.',
    example: 'Vrei să mergi cu două pisici într-o singură deplasare. Cere două intervale consecutive sau un interval comun confirmat de cabinet. Dacă mergeți în două mașini, află pe ce nume trebuie să se prezinte al doilea însoțitor.',
    questions: ['Rezerv câte un interval pentru fiecare animal?', 'Cum pot obține două locuri consecutive la același medic?', 'Ce documente aduc pentru fiecare animal?'],
  },
  GROOMING: {
    title: 'Cum estimează salonul durata unei ședințe de grooming?',
    intro: 'Descrie talia animalului, lungimea blănii și serviciile dorite. Verifică dacă pachetul include spălat, uscat și tuns sau dacă unele operațiuni se aleg separat. Întreabă și cum afli când poți veni la preluare.',
    example: 'Ai doi câini de aceeași talie, unul cu blană scurtă și unul cu blană lungă. Cere două estimări de timp înainte să alegi intervale consecutive. Precizează dacă vrei să îi aduci împreună și să îi ridici în același timp.',
    questions: ['Ce categorie de talie aleg din formular?', 'Uscarea și descurcarea blănii sunt incluse?', 'Mă anunțați când pot veni să preiau animalul?'],
  },
  AVOCATURA: {
    title: 'Cum rezervi timp pentru o discuție și pentru citirea documentelor?',
    intro: 'Spune pe scurt despre ce tip de întâlnire este vorba, câte documente ai și care este termenul până la care ai nevoie de discuție. Cere cabinetului un canal potrivit pentru transmiterea documentelor confidențiale.',
    example: 'Vrei să discuți un contract de 18 pagini cu trei anexe. Întreabă dacă lectura are loc înainte sau în timpul întâlnirii. Dacă ai nevoie și de observații în scris, cere separat data livrării și tariful.',
    questions: ['Cum se programează timpul pentru citirea documentelor?', 'Prin ce canal îmi recomandați să trimit documentele?', 'Pot solicita și un rezumat scris al întâlnirii?'],
  },
  MEDITATII: {
    title: 'Cum alegi între o lecție individuală și una în grup?',
    intro: 'Precizează clasa, materia și ce vrei să poți rezolva după lecție. Pentru un grup întreabă câți elevi participă, ce capitol lucrează și cum primește fiecare elev feedback asupra temelor.',
    example: 'Mai ai patru săptămâni până la o simulare. Dacă grupa lucrează deja teste integrale, iar tu vrei să recapitulezi un singur capitol, întreabă dacă poți începe cu o lecție dedicată acelui capitol înainte de a te alătura grupei.',
    questions: ['Ce capitol lucrează acum grupa și câți elevi participă?', 'Cât durează o lecție și ce materiale sunt incluse?', 'Cum primesc observații asupra exercițiilor de acasă?'],
  },
  LIMBI_STRAINE: {
    title: 'Test de nivel, conversație sau curs pentru examen?',
    intro: 'Descrie o situație în care vrei să folosești limba. Dacă urmărești un examen, precizează denumirea și data. Pentru o grupă deja formată întreabă ce nivel se lucrează și cum este evaluată încadrarea.',
    example: 'Ai un interviu în engleză peste trei săptămâni și vrei să simulezi prezentarea unui proiect. Cere o sesiune în care să poți susține prezentarea, răspunde la întrebări și primi observații. Întreabă cât timp de conversație îți revine într-o grupă.',
    questions: ['Pot face o evaluare înainte să aleg grupa?', 'Se pot exersa situații profesionale în timpul lecției?', 'Manualul și accesul la exercițiile online sunt incluse?'],
  },
  SERVICE_AUTO: {
    title: 'Ora de la service înseamnă predarea sau ridicarea mașinii?',
    intro: 'Clarifică ce se întâmplă la ora aleasă. Recepția mașinii, constatarea și execuția lucrării pot avea calendare diferite. Întreabă ce informații despre model și motorizare trebuie să comunici din timp.',
    example: 'Lași mașina la 08:30 și ai nevoie de ea la 15:00. Spune ora limită înainte de rezervare și cere o estimare pentru constatare. Stabiliți cum primești devizul și la ce oră veți discuta despre eventualele lucrări suplimentare.',
    questions: ['Ora afișată este pentru recepție sau pentru începerea lucrării?', 'Ce date ale mașinii sunt utile înainte de vizită?', 'Cum primesc devizul și estimarea pentru ridicare?'],
  },
  DETAILING_AUTO: {
    title: 'Cum compari două pachete de detailing interior?',
    intro: 'Notează ce suprafețe vrei să fie curățate. Compară ofertele pe aceleași elemente, de la scaune și mochetă până la plafon și portbagaj. Verifică dacă prețul depinde de dimensiunea mașinii sau de starea interiorului.',
    example: 'Pleci la drum a doua zi dimineață cu o mașină cu șapte locuri. Confirmă că pachetul include rândul al treilea și întreabă când sunt scaunele uscate și mașina pregătită de plecare. Adaugă și timpul pentru golirea portbagajului înainte de predare.',
    questions: ['Ce suprafețe și câte locuri acoperă pachetul?', 'Cum se stabilește costul pentru păr de animale sau pete?', 'La ce oră pot prelua mașina cu interiorul uscat?'],
  },
  CONSTRUCTII: {
    title: 'Cum pregătești o vizită pentru măsurători și ofertă?',
    intro: 'Precizează localitatea, tipul lucrării și suprafața aproximativă. Verifică dacă prima programare este o discuție la sediu sau o deplasare la adresă și cine trebuie să asigure accesul în spațiu.',
    example: 'Pentru înlocuirea a trei ferestre într-un apartament, notează etajul, accesul la lift și camerele vizate. Dacă vrei să compari două oferte, cere aceleași poziții în ambele, inclusiv demontarea, transportul și finisarea golurilor.',
    questions: ['Deplasarea și măsurătorile se taxează separat?', 'Ce fotografii sau dimensiuni orientative vă ajută înainte de vizită?', 'Când pot primi oferta cu materialele și manopera separate?'],
  },
  EVENT_VENUE: {
    title: 'Ce ore rezervi pentru sală, montaj și strângerea decorului?',
    intro: 'Calculează timpul de acces de la sosirea primului furnizor până la ieșirea ultimei echipe. Confirmă numele sălii și capacitatea pentru aranjamentul dorit. O sală cu mese și ring de dans poate avea altă capacitate decât una cu scaune în rânduri.',
    example: 'Invitații vin la 17:00 și pleacă la 22:00. Ai două ore de montaj și o oră pentru eliberarea sălii. Cere acces între 15:00 și 23:00, adică opt ore pentru un eveniment de cinci ore. Verifică dacă montajul intră în tariful de închiriere.',
    questions: ['Câți invitați încap cu mese și ring de dans?', 'Care este intervalul de acces pentru furnizori?', 'Ce include tariful sălii și cum se confirmă data evenimentului?'],
  },
}
