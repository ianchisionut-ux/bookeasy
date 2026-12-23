import { CookiePreferencesButton } from '@/components/cookie-preferences-button'
import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage } from '@/components/ui/legal-page'
import { company } from '@/lib/company'

export const metadata: Metadata = { title: 'Politica de cookie-uri | BookEasy', description: 'Cookie-urile si stocarea locala folosite de BookEasy.' }

export default function CookiesPage() {
  return (
    <LegalPage title="Politică de cookie-uri" updatedAt="23 decembrie 2026" version="1.6" description="Informații despre cookie-uri, localStorage, statistici și gestionarea preferințelor.">
      <h2>1. Ce sunt cookie-urile?</h2><p>Cookie-urile sunt fișiere de mici dimensiuni salvate de browser. BookEasy folosește și <strong>localStorage</strong> sau <strong>sessionStorage</strong> pentru preferințe locale. Măsurarea reclamelor prin Meta Pixel este opțională și pornește numai după acordul separat al vizitatorului. Pentru reclamele Google de pe pagina Descoperă, acordul se cere prin mesajul de consimțământ al Google.</p>
      <h2>2. Cookie-uri strict necesare</h2><p>Acestea asigură autentificarea, securitatea și navigarea. Nu pot fi dezactivate din banner deoarece Platforma nu ar putea funcționa corect.</p>
      <table><thead><tr><th>Nume/categorie</th><th>Scop</th><th>Durată orientativă</th></tr></thead><tbody>
        <tr><td><code>authjs.session-token</code> / varianta <code>__Secure-</code></td><td>Sesiunea autentificată BookEasy</td><td>30 de zile, cu reînnoire conform sesiunii</td></tr>
        <tr><td><code>authjs.csrf-token</code>, <code>authjs.callback-url</code></td><td>Protecția autentificării și revenirea la pagina solicitată</td><td>Sesiune / termen scurt</td></tr>
        <tr><td><code>bookeasy_superadmin_business</code></td><td>Acces temporar autorizat al Super Adminului în contul unei afaceri</td><td>8 ore</td></tr>
        <tr><td>Cookie-uri ale procesatorului de plăți</td><td>Securitate și prevenirea fraudei, numai când utilizatorul deschide pagina procesatorului</td><td>Conform politicii procesatorului</td></tr>
      </tbody></table>
      <h2>3. Stocare funcțională în browser</h2><table><thead><tr><th>Cheie</th><th>Tip</th><th>Scop</th></tr></thead><tbody>
        <tr><td><code>bookeasy_cookie_consent_v3</code></td><td>localStorage</td><td>Alegerile pentru memorarea datelor de rezervare, statisticile Cloudflare, Google Analytics și Meta Pixel, cu data alegerii. Rămâne până la modificare sau ștergere.</td></tr>
        <tr><td><code>bookeasy_customer_info</code></td><td>localStorage, opțional</td><td>Memorarea locală a numelui și telefonului completate la rezervare, numai după acord</td></tr>
        <tr><td>Preferința numelui operatorului</td><td>localStorage, utilizator autentificat</td><td>Afișarea operatorului în conversațiile gestionate din dashboard</td></tr>
        <tr><td><code>bookeasy-install-dismissed</code></td><td>sessionStorage</td><td>Ascunderea bannerului de instalare PWA pentru sesiunea curentă</td></tr>
        <tr><td><code>bookeasy-client-preferred-city-v1</code></td><td>localStorage</td><td>Memorează orașul ales manual sau determinat cu permisiunea de locație. Salvează numele orașului.</td></tr>
        <tr><td><code>bookeasy-client-favorites-v1</code></td><td>localStorage</td><td>Păstrează local lista afacerilor marcate ca favorite până la modificare sau ștergere.</td></tr>
        <tr><td><code>bookeasy_arrivals_v1</code></td><td>localStorage</td><td>Păstrează identificatorul și tokenul programării pentru funcția de anunțare a sosirii, dacă o activezi. Intrarea este curățată după sosire ori expirarea ferestrei programării.</td></tr>
        <tr><td><code>bookeasy-client-install-dismissed-v1</code></td><td>localStorage</td><td>Ascunderea permanentă pe acest dispozitiv a bannerului de instalare pentru clienți, după închiderea cu X</td></tr>
        <tr><td><code>bookeasy-client-installed-v1</code></td><td>localStorage</td><td>Ascunderea bannerului după instalarea aplicației pe dispozitiv</td></tr>
      </tbody></table>
      <h2>4. Analiză și marketing</h2>
      <p>Cloudflare Web Analytics se activează după acordul separat pentru statistici de vizitare. Încărcăm instrumentul doar pe pagini publice selectate, precum Descoperă, Harta, Contact și Înscriere; navigarea internă fără reîncărcarea paginii nu este urmărită. Rapoartele Cloudflare nu includ parametrii din adrese. BookEasy păstrează separat contoare agregate pe zi și campanie, fără email, IP sau identificator de vizitator în aceste contoare.</p>
      <p>Google Analytics 4, dacă este configurat, se încarcă numai după acordul separat pentru Google Analytics. Măsoară vizitele pe pagini publice selectate, inclusiv trecerile dintre aceste pagini. Folosește cookie-uri precum <code>_ga</code> și <code>_ga_*</code> pentru a distinge vizitele și sesiunile. Rapoartele pot include sursa vizitei, etichete de campanie și informații despre browser și dispozitiv. Excludem vizualizările paginilor de rezervare, cont, administrare și plată. Putem măsura separat trimiterea unei rezervări, fără numele sau telefonul clientului.</p>
      <p>Cu același acord, cookie-ul propriu <code>__Secure-bookeasy-signal</code> păstrează până la 7 zile codul ultimei campanii eligibile și momentul vizitei. Asociem codul rezervării pentru a număra programările din campanii. Signal primește doar totalurile pe campanie, fără identificatorul rezervării sau datele de contact. O altă campanie înlocuiește atribuirea. Retragerea acordului șterge cookie-ul și oprește atribuirea pentru rezervările viitoare.</p>
      <p>Dacă este configurat, Meta Pixel se încarcă pe pagina de înscriere după acordul separat pentru măsurarea reclamelor. Poate transmite către Meta vizita și evenimentul <code>CompleteRegistration</code>. Meta poate folosi cookie-uri precum <code>_fbp</code> și <code>_fbc</code>.</p>
      <p>Google AdSense se încarcă numai pe pagina Descoperă, unde afișează un singur anunț marcat „Publicitate”. La prima vizită, Google afișează propriul mesaj de consimțământ, certificat IAB TCF, cu opțiunile Consimțământ, Refuz și Gestionați opțiunile. Fără acord, Google poate afișa doar reclame nepersonalizate sau limitate. Google și partenerii săi pot folosi cookie-uri și identificatori (de exemplu <code>__gads</code>, <code>__gpi</code>, <code>FCCDCF</code>) pentru afișarea, limitarea frecvenței și măsurarea reclamelor și pentru a reține alegerea. Detalii: <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">cum folosește Google datele de pe site-urile partenere</a>. Poți schimba alegerea oricând din Setări cookie-uri, butonul „Reclame Google pe pagina Descoperă”.</p>
      <h2>5. Gestionarea preferințelor</h2><p>Poți modifica sau retrage oricând alegerile pentru memorarea datelor, statistici și marketing, din butonul de mai jos sau din footer. Poți șterge cookie-urile și datele locale și din setările browserului. Blocarea cookie-urilor strict necesare poate împiedica autentificarea.</p><CookiePreferencesButton className="btn-secondary mt-3" />
      <h2>6. Servicii terțe</h2><p>Hărțile Google, autentificarea OAuth, canalele Meta și paginile procesatorilor de plăți pot folosi propriile tehnologii pe domeniile lor. Consultă politicile acelor furnizori. Detalii suplimentare sunt disponibile în <Link href="/legal/confidentialitate">Politica de confidențialitate</Link>.</p>
      <h2>7. Contact</h2><p>Operator: {company.legalName}, CUI {company.cui}, {company.tradeRegistryNumber}. Întrebări: <a href={`mailto:${company.privacyEmail}`}>{company.privacyEmail}</a>.</p>
    </LegalPage>
  )
}
