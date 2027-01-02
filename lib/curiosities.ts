// Curiozitățile din campania „Știai că?” (decembrie 2026), câte 3 pe categorie.
// Imaginile sunt generate cu AI pentru campanie; nu le prezentăm drept fotografii de la afaceri.
import type { PublicCategory } from './business-categories'

export type Curiosity =
  | { t: 'num'; big: string; label: string; text: string; image?: CuriosityImage }
  | { t: 'myth'; myth: string; truth: string; image?: CuriosityImage }
  | { t: 'head'; head: string; text: string; image?: CuriosityImage }
export type CuriosityImage = { src: string; alt: string; width: number; height: number }
export type CategoryCuriosities = { category: PublicCategory; topic: string; facts: Curiosity[] }

export const CURIOSITIES: CategoryCuriosities[] = [
  {
    "category": "SALON",
    "topic": "părul tău",
    "facts": [
      {
        "t": "num",
        "big": "1 cm",
        "label": "pe lună",
        "text": "Atât crește în medie părul de pe scalp. Tunsul nu îl face să crească mai repede, doar îl păstrează sănătos la vârfuri.",
        "image": {
          "src": "/stiai-ca/salon-a.webp",
          "alt": "Coafeză care pieptănă părul lung și sănătos al unei cliente într-un salon luminos",
          "width": 1200,
          "height": 1200
        }
      },
      {
        "t": "num",
        "big": "50–100",
        "label": "fire pe zi",
        "text": "E normal să pierzi atâtea fire zilnic. Foliculii lucrează decalat, de aceea părul nu cade niciodată tot odată.",
        "image": {
          "src": "/stiai-ca/salon-b.webp",
          "alt": "Femeie care își perie părul lung lângă o fereastră, cu câteva fire prinse în perie",
          "width": 1200,
          "height": 1200
        }
      },
      {
        "t": "myth",
        "myth": "Părul ud se poate peria la fel ca cel uscat.",
        "truth": "Ud, firul e mai fragil: se întinde și se rupe ușor. Descurcă-l cu degetele sau cu un pieptene cu dinți rari.",
        "image": {
          "src": "/stiai-ca/salon-c.webp",
          "alt": "Femeie care își descurcă părul ud cu un pieptene cu dinți rari după duș",
          "width": 1200,
          "height": 1200
        }
      }
    ]
  },
  {
    "category": "EVENT_VENUE",
    "topic": "petreceri și evenimente",
    "facts": [
      {
        "t": "head",
        "head": "„Banchet” vine de la o bancă",
        "text": "Cuvântul vine din italianul „banchetto”, adică băncuța pe care stăteau invitații la masă.",
        "image": {
          "src": "/stiai-ca/event-venue-a.webp",
          "alt": "Masă lungă de banchet cu lumânări și flori într-o sală rustică",
          "width": 1200,
          "height": 1200
        }
      },
      {
        "t": "head",
        "head": "Tortul de nuntă și o clopotniță",
        "text": "Legenda spune că tortul cu etaje a fost inspirat de turla bisericii St Bride din Londra.",
        "image": {
          "src": "/stiai-ca/event-venue-b.webp",
          "alt": "Tort de nuntă alb cu etaje, cu turla unei biserici vechi vizibilă pe fereastră",
          "width": 1200,
          "height": 1200
        }
      },
      {
        "t": "num",
        "big": "Sâmbăta",
        "label": "se ocupă prima",
        "text": "E ziua cea mai cerută la săli. Vinerea sau duminica găsești mai ușor loc, de multe ori în condiții mai bune.",
        "image": {
          "src": "/stiai-ca/event-venue-c.webp",
          "alt": "Sală de evenimente pregătită cu mese rotunde și ghirlande de lumini",
          "width": 1200,
          "height": 1200
        }
      }
    ]
  },
  {
    "category": "EPILARE",
    "topic": "epilare",
    "facts": [
      {
        "t": "myth",
        "myth": "După ras, părul crește mai gros și mai închis.",
        "truth": "Fals. Firul tăiat drept doar se simte mai aspru când crește. Grosimea și culoarea nu se schimbă."
      },
      {
        "t": "head",
        "head": "Laserul „vede” culoarea",
        "text": "Ținta lui e pigmentul din fir. De aceea merge cel mai bine pe păr închis și mult mai slab pe firele blonde sau albe."
      },
      {
        "t": "num",
        "big": "6–8",
        "label": "ședințe, de obicei",
        "text": "Firele sunt în faze diferite de creștere și doar cele active răspund. Rezultatul vine în timp, nu dintr-o ședință."
      }
    ]
  },
  {
    "category": "MASAJ",
    "topic": "masaj și spa",
    "facts": [
      {
        "t": "head",
        "head": "„Spa” e numele unui oraș",
        "text": "Orașul Spa din Belgia era faimos pentru izvoarele lui termale. Numele lui a ajuns să denumească orice loc de relaxare cu apă.",
        "image": {
          "src": "/stiai-ca/masaj-a.webp",
          "alt": "Bazin termal aburind într-un oraș-stațiune istoric, înconjurat de clădiri vechi și păduri",
          "width": 1200,
          "height": 800
        }
      },
      {
        "t": "num",
        "big": "1.800+",
        "label": "ani de băi la Herculane",
        "text": "Romanii foloseau deja izvoarele de la Băile Herculane. Inscripțiile lor de acolo au aproape două milenii.",
        "image": {
          "src": "/stiai-ca/masaj-b.webp",
          "alt": "Băi termale romane din piatră, cu arcade și aburi, într-o vale montană",
          "width": 1200,
          "height": 800
        }
      },
      {
        "t": "head",
        "head": "Una dintre cele mai vechi terapii",
        "text": "Masajul apare deja în texte vechi din China, India și Egipt, cu mii de ani înaintea spa-urilor moderne."
      }
    ]
  },
  {
    "category": "COSMETICA",
    "topic": "îngrijirea tenului",
    "facts": [
      {
        "t": "head",
        "head": "Pielea e cel mai mare organ",
        "text": "Te protejează, îți reglează temperatura și simte totul. Merită îngrijită ca orice alt organ.",
        "image": {
          "src": "/stiai-ca/cosmetica-a.webp",
          "alt": "Portret al unei femei cu tenul luminos și sănătos",
          "width": 864,
          "height": 1152
        }
      },
      {
        "t": "num",
        "big": "4",
        "label": "săptămâni",
        "text": "Cam atât îi ia stratului de suprafață al pielii să se reînnoiască la un adult tânăr. Cu vârsta, ritmul încetinește.",
        "image": {
          "src": "/stiai-ca/cosmetica-b.webp",
          "alt": "Femeie care își aplică cremă hidratantă pe față în baie",
          "width": 864,
          "height": 1152
        }
      },
      {
        "t": "head",
        "head": "Timpul pentru discuția de început",
        "text": "Întreabă cât durează prima vizită, inclusiv discuția despre îngrijirea tenului și alegerea etapelor din ședință."
      }
    ]
  },
  {
    category: 'LASHES',
    topic: 'gene și extensii',
    facts: [
      { t: 'head', head: 'Laminare sau extensii?', text: 'Laminarea schimbă curbura genelor naturale. Pentru mai multă lungime prin adăugarea de fire, întreabă despre extensii.', image: { src: '/stiai-ca/cosmetica-c.webp', alt: 'Prim-plan cu un ochi și genele naturale', width: 1152, height: 864 } },
      { t: 'head', head: 'Fotografia de referință', text: 'Spune ce îți place în fotografia aleasă. Poate fi curbura, densitatea sau felul în care se schimbă lungimea spre colțul ochiului.' },
      { t: 'head', head: 'Timp pentru îndepărtare', text: 'Dacă schimbi setul, verifică înainte de rezervare dacă tehniciana are nevoie de un interval suplimentar pentru îndepărtarea extensiilor existente.' },
    ],
  },
  {
    category: 'MAKE_UP',
    topic: 'machiajul profesional',
    facts: [
      { t: 'head', head: 'Lumina din fotografii', text: 'La proba de machiaj, privește rezultatul și la lumină naturală. O fotografie făcută lângă fereastră te ajută să compari nuanțele.' },
      { t: 'num', big: '3', label: 'ore', text: 'Dacă trei persoane se programează pe rând la același artist și fiecare machiaj durează o oră, rezervă cel puțin trei ore, plus pauzele dintre ședințe.' },
      { t: 'head', head: 'Retușuri în timpul evenimentului', text: 'Dacă vrei să refaci machiajul buzelor după masă, întreabă artistul ce nuanță va folosi și ce să iei cu tine.' },
    ],
  },
  {
    "category": "COAFURA_FRIZERIE",
    "topic": "frizerie",
    "facts": [
      {
        "t": "head",
        "head": "Frizerii erau și „chirurgi”",
        "text": "În Evul Mediu, bărbierii scoteau și dinți și luau sânge. Stâlpul cu dungi roșii și albe de la frizerii vine de atunci.",
        "image": {
          "src": "/stiai-ca/coafura-frizerie-a.webp",
          "alt": "Frizerie veche cu stâlp cu dungi roșii și albe și scaun clasic de frizer",
          "width": 1200,
          "height": 800
        }
      },
      {
        "t": "myth",
        "myth": "Tunsul doare, doar că nu simțim.",
        "truth": "Firul de păr e keratină, fără nervi. Doar rădăcina, din piele, e „vie”. De aceea foarfeca nu doare.",
        "image": {
          "src": "/stiai-ca/coafura-frizerie-b.webp",
          "alt": "Frizer care tunde un client cu foarfeca și pieptenele",
          "width": 1200,
          "height": 800
        }
      },
      {
        "t": "num",
        "big": "≈100 g",
        "label": "pe un singur fir",
        "text": "Atât poate susține un fir de păr sănătos înainte să se rupă. Structura lui e surprinzător de rezistentă.",
        "image": {
          "src": "/stiai-ca/coafura-frizerie-c.webp",
          "alt": "Un fir de păr lângă un măr roșu, pe un fundal întunecat",
          "width": 1152,
          "height": 864
        }
      }
    ]
  },
  {
    "category": "NUTRITIE_WELLNESS",
    "topic": "nutriție",
    "facts": [
      {
        "t": "num",
        "big": "60%",
        "label": "din corp e apă",
        "text": "La un adult, cam atât din greutatea corpului e apă. De aceea hidratarea contează chiar și iarna."
      },
      {
        "t": "head",
        "head": "Morcovii erau mov",
        "text": "Primii morcovi cultivați erau mov și galbeni. Cei portocalii s-au răspândit abia în secolul XVII, din Olanda."
      },
      {
        "t": "num",
        "big": "20 min",
        "label": "până la sațietate",
        "text": "Atât îi ia creierului să primească semnalul că ești sătul. Mâncatul încet te ajută să nu exagerezi."
      }
    ]
  },
  {
    "category": "LOC_JOACA",
    "topic": "joacă",
    "facts": [
      {
        "t": "head",
        "head": "Joaca e un drept oficial",
        "text": "Convenția ONU cu privire la drepturile copilului recunoaște explicit dreptul fiecărui copil la joacă și odihnă.",
        "image": {
          "src": "/stiai-ca/loc-joaca-a.webp",
          "alt": "Copii care se joacă veseli într-un loc de joacă interior colorat",
          "width": 1200,
          "height": 800
        }
      },
      {
        "t": "head",
        "head": "Piscina cu bile e din anii '70",
        "text": "A apărut în SUA, în anii '70, și a devenit rapid vedeta locurilor de joacă din toată lumea."
      },
      {
        "t": "head",
        "head": "Joaca e și școală",
        "text": "Prin joacă, copiii învață cuvinte noi, reguli, răbdare și cum să negocieze cu ceilalți.",
        "image": {
          "src": "/stiai-ca/loc-joaca-c.webp",
          "alt": "Copii care construiesc un turn din cuburi de lemn și fac puzzle",
          "width": 1200,
          "height": 800
        }
      }
    ]
  },
  {
    "category": "SERVICE_AUTO",
    "topic": "mașina ta",
    "facts": [
      {
        "t": "num",
        "big": "7°C",
        "label": "pragul anvelopelor",
        "text": "Sub această temperatură, anvelopele de vară își pierd mult din aderență. De aici „regula celor 7 grade”."
      },
      {
        "t": "num",
        "big": "0,1 bar",
        "label": "la fiecare 10°C",
        "text": "Cam atât scade presiunea în anvelope când se răcește vremea. Verifică-o mai des iarna."
      },
      {
        "t": "head",
        "head": "Primul road trip l-a făcut o femeie",
        "text": "În 1888, Bertha Benz a condus 106 km cu mașina soțului ei, Karl Benz, fără să-i spună. A fost primul drum lung cu automobilul."
      }
    ]
  },
  {
    "category": "MEDICAL_ESTETIC",
    "topic": "estetica medicală",
    "facts": [
      {
        "t": "head",
        "head": "Soarele îmbătrânește pielea",
        "text": "Expunerea la soare e una dintre principalele cauze ale ridurilor și petelor. De aceea SPF-ul contează și iarna."
      },
      {
        "t": "head",
        "head": "Botoxul a început la ochi",
        "text": "Toxina botulinică a fost folosită medical întâi pentru tratarea strabismului, cu ani înainte de uzul estetic."
      },
      {
        "t": "head",
        "head": "Corpul face deja acid hialuronic",
        "text": "Substanța din multe fillere se găsește în mod natural în piele și în articulații, unde ajută la hidratare."
      }
    ]
  },
  {
    "category": "VETERINAR",
    "topic": "animalele de companie",
    "facts": [
      {
        "t": "num",
        "big": "45.000 Hz",
        "label": "aude un câine",
        "text": "Noi auzim până la circa 20.000 Hz. Câinii aud mult mai fin, de aceea artificiile îi sperie atât de tare."
      },
      {
        "t": "head",
        "head": "Pisicile nu simt gustul dulce",
        "text": "Le lipsește receptorul pentru dulce. Nu-ți face griji că pisica „vrea prăjitură”: o atrage altceva."
      },
      {
        "t": "myth",
        "myth": "Puțină ciocolată nu-i face rău câinelui.",
        "truth": "Ciocolata conține teobromină, toxică pentru câini. Cu cât e mai neagră, cu atât e mai periculoasă."
      }
    ]
  },
  {
    "category": "NAILS",
    "topic": "unghii",
    "facts": [
      {
        "t": "num",
        "big": "3 mm",
        "label": "pe lună",
        "text": "Atât cresc în medie unghiile de la mâini. Cele de la picioare cresc cam de două ori mai încet.",
        "image": {
          "src": "/stiai-ca/nails-a.webp",
          "alt": "Manichiuristă care aplică ojă pe unghiile unei cliente",
          "width": 1152,
          "height": 864
        }
      },
      {
        "t": "myth",
        "myth": "Petele albe de pe unghii înseamnă lipsă de calciu.",
        "truth": "De cele mai multe ori sunt urme ale unor mici lovituri la baza unghiei. Dispar pe măsură ce unghia crește.",
        "image": {
          "src": "/stiai-ca/nails-b.webp",
          "alt": "Unghii examinate cu o lupă la un salon de manichiură",
          "width": 1152,
          "height": 864
        }
      },
      {
        "t": "num",
        "big": "6 luni",
        "label": "pentru o unghie nouă",
        "text": "Cam atât îi ia unei unghii de la mână să se refacă complet. La picioare poate dura și peste un an.",
        "image": {
          "src": "/stiai-ca/nails-c.webp",
          "alt": "Mâini cu unghii naturale sănătoase, așezate pe un prosop",
          "width": 1152,
          "height": 864
        }
      }
    ]
  },
  {
    "category": "FITNESS",
    "topic": "fitness",
    "facts": [
      {
        "t": "num",
        "big": "66",
        "label": "de zile",
        "text": "Atât îi ia, în medie, unui obicei nou să devină automat, potrivit unui studiu de la University College London. Nu 21."
      },
      {
        "t": "myth",
        "myth": "Febra musculară vine din acidul lactic.",
        "truth": "Lactatul dispare la scurt timp după antrenament. Durerea de a doua zi vine din micro-leziuni care se refac și fac mușchiul mai puternic."
      },
      {
        "t": "head",
        "head": "Mușchii au memorie",
        "text": "După o pauză, îți recapeți forma mai repede decât prima dată. Mușchii „țin minte” antrenamentele din trecut."
      }
    ]
  },
  {
    "category": "LIMBI_STRAINE",
    "topic": "limbi străine",
    "facts": [
      {
        "t": "num",
        "big": "7.000+",
        "label": "limbi",
        "text": "Atâtea limbi se vorbesc azi în lume. Multe dintre ele au mai puțin de câteva mii de vorbitori."
      },
      {
        "t": "head",
        "head": "Jumătate din lume e bilingvă",
        "text": "Se estimează că peste jumătate dintre oameni vorbesc cel puțin două limbi. A ști doar una e, de fapt, excepția."
      },
      {
        "t": "num",
        "big": "1.000",
        "label": "de cuvinte",
        "text": "Cu cele mai folosite cuvinte ale unei limbi înțelegi deja o mare parte din conversațiile de zi cu zi."
      }
    ]
  },
  {
    "category": "DETAILING_AUTO",
    "topic": "detailing",
    "facts": [
      {
        "t": "head",
        "head": "Zgârieturile vin de la spălare",
        "text": "Cele mai multe zgârieturi fine în formă de cerc apar la spălarea greșită, cu bureți sau lavete murdare, nu în trafic.",
        "image": {
          "src": "/stiai-ca/detailing-auto-a.webp",
          "alt": "Detailer care spală o mașină închisă la culoare cu o mănușă din microfibră",
          "width": 1200,
          "height": 800
        }
      },
      {
        "t": "head",
        "head": "Ceara vine dintr-un palmier",
        "text": "Ceara de carnauba se obține din frunzele unui palmier din Brazilia. E una dintre cele mai dure ceruri naturale.",
        "image": {
          "src": "/stiai-ca/detailing-auto-b.webp",
          "alt": "Palmier de carnauba lângă o cutie de ceară auto pe o ladă de lemn",
          "width": 864,
          "height": 1152
        }
      },
      {
        "t": "myth",
        "myth": "Iarna nu are rost să speli mașina.",
        "truth": "Sarea de pe drum, amestecată cu zăpada topită, grăbește rugina, mai ales pe dedesubt. Iarna spălarea contează și mai mult."
      }
    ]
  },
  {
    "category": "PSIHOLOGIE",
    "topic": "minte și emoții",
    "facts": [
      {
        "t": "num",
        "big": "47%",
        "label": "din timp",
        "text": "Atât ne „zboară” gândurile în altă parte, arată un studiu Harvard. Mintea rătăcește cam jumătate din zi."
      },
      {
        "t": "head",
        "head": "Numește emoția, o îmblânzești",
        "text": "Studiile arată că simplul fapt de a pune în cuvinte ce simți face emoția mai ușor de gestionat."
      },
      {
        "t": "head",
        "head": "Ce e neterminat nu ne dă pace",
        "text": "Ne amintim mai ușor sarcinile începute și neterminate. Fenomenul se numește efectul Zeigarnik."
      }
    ]
  },
  {
    "category": "MEDITATII",
    "topic": "învățat",
    "facts": [
      {
        "t": "head",
        "head": "Curba uitării",
        "text": "Încă din 1885, psihologul Ebbinghaus a arătat că uităm o mare parte din ce am învățat în primele zile, dacă nu repetăm."
      },
      {
        "t": "head",
        "head": "Somnul fixează lecția",
        "text": "În timpul somnului, creierul consolidează ce ai învățat peste zi. Nopțile albe dinaintea testelor sabotează memoria."
      },
      {
        "t": "myth",
        "myth": "Recititul lecției de mai multe ori e cea mai bună metodă.",
        "truth": "Mai eficient e să-ți testezi singur memoria: încearcă să-ți amintești fără să te uiți, apoi verifică."
      }
    ]
  },
  {
    "category": "KINETOTERAPIE",
    "topic": "corpul în mișcare",
    "facts": [
      {
        "t": "num",
        "big": "600+",
        "label": "de mușchi",
        "text": "Atâția mușchi are corpul uman. Toți au nevoie de mișcare ca să rămână puternici."
      },
      {
        "t": "head",
        "head": "Discurile „mănâncă” prin mișcare",
        "text": "Discurile dintre vertebre nu au vase de sânge proprii. Se hrănesc prin mișcare, iar statul nemișcat le face rău."
      },
      {
        "t": "num",
        "big": "10 ani",
        "label": "pentru un schelet nou",
        "text": "Osul se reface continuu. Cam la fiecare zece ani, scheletul tău s-a reînnoit aproape complet."
      }
    ]
  },
  {
    "category": "GROOMING",
    "topic": "câini și pisici",
    "facts": [
      {
        "t": "head",
        "head": "Câinii transpiră prin lăbuțe",
        "text": "Glandele lor sudoripare sunt mai ales în pernuțele labelor. Răcorirea o fac în principal gâfâind."
      },
      {
        "t": "head",
        "head": "Nasul e ca o amprentă",
        "text": "Desenul de pe nasul fiecărui câine e unic, la fel ca amprentele noastre."
      },
      {
        "t": "num",
        "big": "30–50%",
        "label": "din timpul treaz",
        "text": "Atât își petrec pisicile făcându-și toaleta. Periatul regulat le ajută să înghită mai puțin păr."
      }
    ]
  },
  {
    "category": "CURSURI",
    "topic": "învățat lucruri noi",
    "facts": [
      {
        "t": "head",
        "head": "Creierul învață toată viața",
        "text": "Neuroplasticitatea înseamnă că creierul își face conexiuni noi la orice vârstă. Nu e niciodată prea târziu."
      },
      {
        "t": "head",
        "head": "Explică și vei ține minte",
        "text": "Când îi explici altcuiva ce ai învățat, înțelegi și reții mult mai bine. Profesorii învață de două ori."
      },
      {
        "t": "head",
        "head": "Începutul e cel mai rapid",
        "text": "Primele ore dintr-o abilitate nouă aduc cel mai vizibil progres. De aceea prima lecție e și cea mai motivantă."
      }
    ]
  },
  {
    "category": "SPORT_BAZE",
    "topic": "sport cu prietenii",
    "facts": [
      {
        "t": "head",
        "head": "Padelul s-a născut în Mexic",
        "text": "În 1969, Enrique Corcuera a construit primul teren de padel lângă casa lui din Acapulco."
      },
      {
        "t": "num",
        "big": "410–450 g",
        "label": "o minge de fotbal",
        "text": "Atât trebuie să cântărească o minge oficială de fotbal, conform regulamentului."
      },
      {
        "t": "head",
        "head": "15, 30, 40: de ce?",
        "text": "Nimeni nu știe sigur de ce scorul la tenis sună așa. Cea mai populară teorie spune că venea de la un cadran de ceas."
      }
    ]
  },
  {
    "category": "CLINICA",
    "topic": "corpul uman",
    "facts": [
      {
        "t": "num",
        "big": "206",
        "label": "oase la adult",
        "text": "Bebelușii se nasc cu aproape 300, dar multe se sudează între ele pe măsură ce cresc."
      },
      {
        "t": "head",
        "head": "Smalțul e cel mai dur",
        "text": "Smalțul dinților e cea mai dură substanță din corpul uman, mai dur chiar decât osul."
      },
      {
        "t": "head",
        "head": "Stetoscopul s-a născut din jenă",
        "text": "În 1816, medicul René Laennec a rulat o foaie de hârtie ca să nu-și lipească urechea de pieptul unei paciente."
      }
    ]
  },
  {
    "category": "TATUAJE_PIERCING",
    "topic": "tatuaje",
    "facts": [
      {
        "t": "num",
        "big": "5.300",
        "label": "de ani",
        "text": "Atât de vechi e Ötzi, omul ghețurilor găsit în Alpi. Pe corpul lui s-au găsit zeci de tatuaje."
      },
      {
        "t": "head",
        "head": "De ce tatuajul nu dispare",
        "text": "Cerneala ajunge în derm, stratul de sub suprafața pielii, care nu se descuamează ca epiderma."
      },
      {
        "t": "head",
        "head": "„Tatuaj” vine din Tahiti",
        "text": "Cuvântul vine din „tatau”. A ajuns în Europa în secolul XVIII, odată cu expedițiile căpitanului James Cook."
      }
    ]
  },
  {
    "category": "LOGOPEDIE",
    "topic": "vorbire",
    "facts": [
      {
        "t": "head",
        "head": "Bebelușii aud orice limbă",
        "text": "În primele luni, bebelușii disting sunetele tuturor limbilor. Spre un an, se specializează pe limba pe care o aud acasă."
      },
      {
        "t": "num",
        "big": "100+",
        "label": "de mușchi",
        "text": "Atâția mușchi lucrează împreună când vorbim: buze, limbă, maxilar, gât și respirație."
      },
      {
        "t": "head",
        "head": "„R” vine printre ultimele",
        "text": "Sunetul „r” e printre ultimele pe care le învață copiii. Dacă ai dubii, o evaluare logopedică lămurește."
      }
    ]
  },
  {
    "category": "AVOCATURA",
    "topic": "lege",
    "facts": [
      {
        "t": "num",
        "big": "3 ani",
        "label": "termenul general",
        "text": "Atât e, în general, termenul de prescripție pentru o pretenție civilă în Codul civil român. Nu lăsa lucrurile prea mult."
      },
      {
        "t": "head",
        "head": "Fără proces, prin mediere",
        "text": "În România, multe dispute se pot rezolva legal prin mediere, adesea mai rapid și mai ieftin decât în instanță."
      },
      {
        "t": "num",
        "big": "≈3.750",
        "label": "de ani",
        "text": "Atât de vechi e Codul lui Hammurabi, unul dintre primele coduri de legi scrise din lume."
      }
    ]
  },
  {
    "category": "ESTETICA_REMODELARE",
    "topic": "corp și remodelare",
    "facts": [
      {
        "t": "myth",
        "myth": "Mușchii se transformă în grăsime dacă nu mai faci sport.",
        "truth": "Sunt țesuturi diferite și nu se transformă unul în altul. Doar unul scade, iar celălalt poate crește."
      },
      {
        "t": "head",
        "head": "Celulele de grăsime se micșorează",
        "text": "La adulți, numărul lor rămâne cam constant. Când slăbești, celulele se micșorează, nu dispar."
      },
      {
        "t": "head",
        "head": "Remodelare nu înseamnă slăbire",
        "text": "Procedurile de remodelare conturează zonele. Rezultatul ține mult mai bine cu mișcare și hidratare."
      }
    ]
  },
  {
    "category": "CONSTRUCTII",
    "topic": "clădiri",
    "facts": [
      {
        "t": "head",
        "head": "Cea mai grea clădire e în București",
        "text": "Palatul Parlamentului e în Cartea Recordurilor drept cea mai grea clădire din lume."
      },
      {
        "t": "num",
        "big": "1.900",
        "label": "de ani",
        "text": "De atâta timp stă în picioare cupola Panteonului din Roma, cea mai mare cupolă din beton nearmat din lume."
      },
      {
        "t": "num",
        "big": "8",
        "label": "biserici UNESCO",
        "text": "Atâtea biserici de lemn din Maramureș sunt în patrimoniul mondial UNESCO, construite fără niciun cui de metal."
      }
    ]
  },
  {
    "category": "ACCES_CLUB",
    "topic": "sală și club",
    "facts": [
      {
        "t": "head",
        "head": "Cu un partener tragi mai tare",
        "text": "Studiile despre „efectul Köhler” arată că te antrenezi mai mult și mai intens când ai pe cineva alături."
      },
      {
        "t": "num",
        "big": "3 milioane",
        "label": "de saune",
        "text": "Atâtea saune are Finlanda, la doar 5,5 milioane de locuitori. Practic, o saună la doi finlandezi."
      },
      {
        "t": "head",
        "head": "Ianuarie umple sălile",
        "text": "E luna cu cele mai multe abonamente noi. Secretul celor care rămân: ore fixe în calendar."
      }
    ]
  },
  {
    category: 'HOTEL',
    topic: 'cazarea la hotel',
    facts: [
      { t: 'num', big: '2', label: 'nopți', text: 'Atâtea nopți petreci la hotel dacă ajungi vineri după-amiază și pleci duminică dimineață. La cerere, precizează ambele date.' },
      { t: 'head', head: 'Un pat mare sau două separate?', text: 'Pentru o cameră de două persoane, întreabă recepția ce paturi poate confirma. Este un detaliu important când călătorești cu un coleg.' },
      { t: 'head', head: 'Bagajele pot avea alt program', text: 'Dacă trenul pleacă seara, întreabă dacă poți lăsa bagajele la recepție după predarea camerei și la ce oră le poți ridica.' },
    ],
  },
  {
    category: 'PENSIUNE',
    topic: 'cazarea la pensiune',
    facts: [
      { t: 'head', head: 'Micul dejun înainte de drum', text: 'Când pleci devreme în excursie, verifică ora primei mese. Poți întreba gazda dacă îți poate pregăti un pachet de luat la drum.' },
      { t: 'head', head: 'Două camere pe același etaj', text: 'Dacă vrei să fii aproape de restul familiei, cere camere alăturate încă din primul mesaj și așteaptă confirmarea gazdei.' },
      { t: 'head', head: 'Locul de joacă văzut de pe terasă', text: 'Întreabă gazda cum sunt așezate terasa și locul de joacă. O fotografie de ansamblu a curții te poate ajuta să alegi.' },
    ],
  },
  {
    category: 'CABANA',
    topic: 'sejurul la cabană',
    facts: [
      { t: 'head', head: 'Ultima parte a traseului', text: 'Cere punctul de întâlnire sau poziția parcării și află cât ai de mers cu bagajele până la cabană.' },
      { t: 'num', big: '4', label: 'paturi duble', text: 'Pot oferi opt locuri de dormit. Pentru opt prieteni care vor paturi individuale, contează și felul în care sunt împărțite locurile.' },
      { t: 'head', head: 'Ciubărul la ora potrivită', text: 'Dacă vrei să folosești ciubărul în seara sosirii, întreabă cât durează pregătirea și până când trebuie să anunți gazda.' },
    ],
  },
  {
    category: 'VILA',
    topic: 'vilele de vacanță',
    facts: [
      { t: 'head', head: 'Masa pentru tot grupul', text: 'Verifică numărul de locuri la masă și în interior. Astfel aveți o variantă pentru cină și dacă plouă pe terasă.' },
      { t: 'head', head: 'Dormitorul de la parter', text: 'Când cineva preferă să evite scările, verifică dacă pe același nivel se află și o baie, iar intrarea este accesibilă.' },
      { t: 'head', head: 'Accesul în spațiile comune', text: 'Cere gazdei programul piscinei și al terasei și întreabă dacă aceste spații sunt folosite și de alți oaspeți.' },
    ],
  },
  {
    category: 'APARTAMENT',
    topic: 'apartamentele în regim hotelier',
    facts: [
      { t: 'num', big: '2', label: 'camere', text: 'Un living și un dormitor formează un apartament cu două camere. Întreabă unde este al doilea pat dacă vrei dormitoare separate.' },
      { t: 'head', head: 'Accesul în clădire', text: 'La sosirea târzie, cere instrucțiuni atât pentru intrarea în clădire, cât și pentru apartament. Verifică și cum predai cheia la plecare.' },
      { t: 'head', head: 'Costul pe noapte', text: 'Dacă o ofertă pentru două nopți costă 500 lei și curățenia se plătește separat cu 60 lei, costul mediu este de 280 lei pe noapte.' },
    ],
  },
]
