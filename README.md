# Comunicator

Aplicație de comunicare prin clipit pentru o persoană cu sindrom locked-in. Totul e în română.
Merge în browser, fără cont și fără server. Camera e analizată pe dispozitiv, iar datele
(calibrare, setări, istoric) rămân doar pe dispozitiv.

**Stadiu:** etapa 1 din 5 — detecția clipitului, indicatorul, calibrarea și ecranul de test.

## Pornire pe iPhone

1. Deschide în Safari adresa aplicației: `https://edialex30.github.io/comunicator/`.
2. Pentru ecran complet: **Distribuie** (pătratul cu săgeată în sus) → **Adaugă pe ecranul principal**.
   De acum înainte deschide aplicația de pe iconița **Comunicator**.
   Safari și aplicația de pe ecranul principal își păstrează datele separat, așa că fă calibrarea
   din aplicația deschisă de pe iconiță.
3. Apasă **PORNEȘTE** și permite accesul la cameră. Butonul e necesar pentru că iPhone-ul nu lasă
   o pagină să pornească sunetul, vocea și camera fără o atingere.
4. Prima dată pornește singură calibrarea (~30 de secunde, sau ~45 cu privitul în sus). După ea urmează ecranul de test.

După prima deschidere, aplicația merge și fără internet.

## Setări pe iPhone (o singură dată)

- **Vocea românească:** Configurări → Accesibilitate → Conținut vorbit → Voci → Română → **Ioana**.
  Descarcă varianta „Îmbunătățită”, care sună mai clar.
- **Ecranul să nu se stingă:** Configurări → Ecran și luminozitate → Blocare automată → **Niciodată**.
- **Fără întreruperi:** pornește modul „Nu deranja”. Un apel sau o notificare ar acoperi aplicația.
- **Volum:** pune volumul la maxim și verifică butonul de silențios din lateral.
- **Opțional, Acces ghidat** (Configurări → Accesibilitate → Acces ghidat) blochează telefonul în
  aplicație, ca să nu fie închisă din greșeală.
- Ține telefonul **la încărcat** tot timpul, pentru că camera și detecția consumă mult.

## Poziționarea telefonului

- Folosește un suport flexibil (tip „gât de lebădă”) prins **bine** de pat, ca telefonul să nu poată cădea pe el.
- Telefonul stă **vertical**, drept în fața feței, la **30–40 cm**. Camera din față (sus) trebuie să fie
  la nivelul ochilor sau puțin mai sus.
- Ecranul trebuie să fie paralel cu fața lui. Dacă stă semi-ridicat, înclină telefonul ușor spre el.
  Dacă stă întins, telefonul stă deasupra feței, înclinat spre el.
- **Lumina** trebuie să vină din față sau din lateral, nu din spatele lui: dacă fereastra e în spatele lui,
  trage perdeaua. Noaptea ajută o lampă slabă îndreptată spre perete sau spre față.
- Pe ecranul de test trebuie să apară „Fața se vede”, iar ochii să fie marcați cu puncte galbene.

## Cum se folosește (etapa 1)

| Ochi închiși | Efect |
|---|---|
| sub ~0,6 s | clipit natural, ignorat |
| 0,6 – 2 s | selecție (se aude un „tic” în momentul în care a fost prinsă) |
| 2 – 6 s | pauză / reluare |
| peste 6 s | odihnă: pune pauză, dar nu scoate din pauză |
| 3 clipiri ținute, rapide | CHEAMĂ (alarma vine în etapa 2) |
| privit în sus ~1 s | Înapoi (doar dacă la calibrare s-a văzut clar) |

**Însoțitorul** folosește butonul ☰ din colțul de sus: calibrare, ecran de test, pauză, simulare.
Pe laptop mai sunt și tastele: Spațiu = pauză, R = recalibrare, T = ecranul de test, Esc = închide meniul.

**Simularea** permite testarea fără cameră: ☰ → Pornește simularea. Ține apăsat butonul
„ochi închiși” (sau tasta Spațiu) cât ar ține el ochii închiși. Butonul ⬆ (sau săgeata sus)
înseamnă privit în sus, iar tasta P pune pauză.

## Pe laptop (mai târziu)

- Deschide aceeași adresă în Chrome sau Edge și apasă PORNEȘTE (aplicația trece pe ecran complet).
- Vocea românească în Windows: Setări → Oră și limbă → Vorbire → Adăugați voci → Română (Microsoft Andrei).
  Chrome nu vede întotdeauna vocile instalate așa. Dacă pe ecranul de test, la Diagnostic, apare
  „Voce română: LIPSĂ”, încearcă Microsoft Edge. Etapa dedicată laptopului va rezolva complet problema.
- Laptopul trebuie să stea în priză. În Setări → Sistem → Alimentare, pune ecranul și starea de repaus
  pe „Niciodată” când e în priză.

## Confidențialitate

- Imaginea camerei e analizată pe dispozitiv (cu MediaPipe), nu e salvată și nu e trimisă nicăieri.
- Biblioteca MediaPipe încearcă să trimită la Google statistici de performanță. Aplicația le blochează
  (detalii în `vendor/mediapipe/NOTICE.md`).

## Pentru dezvoltare

- Pornire locală: `node tools/serve.mjs`, apoi deschide http://localhost:8765
- Teste: `npm test` (logica clipitului și calibrarea, pe secvențe simulate)
- Iconițe: `node tools/make-icons.mjs`
- La fiecare publicare crește `VERSION` atât în `js/config.js`, cât și în `sw.js` (un test verifică asta).
