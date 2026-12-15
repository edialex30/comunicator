# Scriere cu patru direcții

## Versiunea 1.1 · Alegerea literelor

Tastatura afișează mereu aceleași grupuri în ordine alfabetică. Cu patru direcții există 16 trasee de două alegeri. Două sunt pentru spațiu și ștergere, cinci pentru A, E, I, R și T. Celelalte nouă deschid câte un grup mic. Fiecare are o cale de întoarcere în jos. Astfel, nicio literă nu cere mai mult de trei alegeri.

Pentru estimare am numărat literele din primele 3.000 de forme ale [listei de frecvență românești](vendor/ro/NOTICE.md), fiecare formă o singură dată. Cele cinci litere alese apar de 7.976 de ori din 17.334. În versiunea 1.0, scrierea exactă a acestor litere și a celorlalte necesita în total 52.002 alegeri. În versiunea 1.1 sunt necesare 44.026, adică o reducere de 15,3% și o medie de 2,54 alegeri pe literă.

Comparația privește exclusiv scrierea literă cu literă. Am exclus spațiile, sugestiile, corecturile și întoarcerea la mijloc. Aceeași listă a servit la alegerea literelor și la numărătoare. Rezultatul descrie eșantionul, iar viteza și confortul pe telefon depind de utilizator. Aplicația nu încarcă lista. Pentru instrucțiuni vezi [ghidul tastaturii](README.md).

---

## Studiul inițial al prototipului 0.9

Secțiunile de mai jos documentează prototipul anterior, inclusiv modul cu grupuri ambigue și durata dublă de menținere. Comenzile, măsurătorile și instrucțiunile din acest studiu aparțin exclusiv acelei versiuni.

Am folosit fiecare direcție pentru un grup fix de litere. Un gest scurt indică grupul, apoi telefonul caută cuvinte compatibile. El poate confirma un cuvânt înainte să termine de indicat literele.

Pentru expresiile familiare ajung inițialele. Cu setările inițiale, **↓ ↑** propune **„Vreau apă”**, iar **↓ ←** propune **„Te iubesc”**. În ambele cazuri, **↑ ținut** adaugă întreaga expresie. Un gest lung se numără o singură dată. Între gesturi, privirea și capul revin la mijloc.

## Ce îngreuna scrierea

- În ecranul inițial, familia trebuia să aleagă între șase moduri înainte de a scrie. Acum pornește direct scrierea și poate găsi celelalte moduri în meniu.
- Tastatura clasică afișa o singură opțiune principală. Unele litere cereau multe deplasări la stânga sau la dreapta, inclusiv atunci când utilizatorul știa ce vrea să scrie. Acum toate literele rămân vizibile și în aceeași poziție.
- O pauză în fluxul camerei putea fi interpretată ca timp petrecut într-un gest. Aplicația anulează acum gestul întrerupt. La revenirea după pauză sau meniu, se cere o poziție neutră înaintea următoarei alegeri.
- O sugestie greșită poate schimba sensul mesajului. Caseta albă cuprinde doar textul ales. Sugestia galbenă are nevoie de confirmare, iar rostirea de o comandă separată. Există și un mod exact pentru cuvinte necunoscute.

## Ce am observat în alte aplicații

| Sursă analizată | Observație | Ce am folosit în Comunicator |
|---|---|---|
| Microsoft Research, [demonstrația GazeSpeak, de la 0:12](https://www.youtube.com/watch?v=Nffiaaw9PvQ&t=12s) și [articolul, figurile 6–7](https://www.microsoft.com/en-us/research/wp-content/uploads/2017/01/gazespeakUpdated.pdf#page=6) | O direcție codifică un grup de litere. Demonstrația arată gesturile pentru litere, apoi un clipit cu un ochi pentru predicție. | Am păstrat ideea unui gest pentru fiecare grup indicat. Am împărțit alfabetul românesc diferit și am mutat comenzile laterale la cap. Pentru confirmare se menține privirea în sus. |
| Google, [tutorialul Look to Speak, de la 0:31](https://www.youtube.com/watch?v=r6WVBSRe_ek&t=31s) și [descrierea proiectului](https://blog.google/company-news/outreach-and-initiatives/accessibility/look-to-speak/) | În film, opțiunile din două coloane se restrâng după fiecare alegere până rămâne expresia dorită. | Modul cu două coloane rămâne disponibil pentru liste scurte. La scriere liberă ar trebui repetate mai multe alegeri pentru fiecare literă, așa că am folosit predicția. |
| Tobii Dynavox, [imaginile cu predicții și mesaje rapide din TD Talk](https://us.tobiidynavox.com/products/td-talk) | În exemplul cu „Happy”, continuarea propusă se distinge vizual. Alte variante sunt la vedere. Există și mesaje rapide. | Textul confirmat și sugestia principală au locuri separate. Celelalte două variante apar mai discret. Nicio literă individuală nu trebuie țintită cu precizie. |
| AssistiveWare, [ghidul ilustrat Proloquo4Text](https://download.assistiveware.com/proloquo4text/files/Proloquo4Text_Quickstart_Guide_English.pdf#page=16) | Predicțiile de cuvinte și propoziții, abrevierile și expresiile ajută în situații diferite. | Familia poate pune expresiile proprii primele. Inițialele funcționează pe aceeași tastatură ca scrierea cuvintelor. |
| Google Research, [studiul SpeakFaster](https://research.google/pubs/using-large-language-models-to-accelerate-communication-for-eye-gaze-typing-users-with-als/) | O propoziție abreviată poate fi extinsă. Trebuie luate în calcul citirea și corectarea propunerilor. Proba de scriere cu privirea a inclus două persoane. | Aplicația caută expresii cunoscute local. Dacă două expresii au același cod, alegerea rămâne la autor. Rezultatele de viteză ale studiului nu se pot transfera direct. |
| MacKenzie și colaboratorii, [H4-Writer](https://www.yorku.ca/mack/uist2011.html) | Patru intrări pot codifica și caractere individuale prin succesiuni de acțiuni. | Pentru nume, neologisme și corecturi există o cale vizibilă în trei gesturi pentru fiecare dintre cele 31 de litere. Nu trebuie memorat câte un cod pentru fiecare. |

## Ce am măsurat

Am folosit primele 3.000 de forme distincte din [lista românească FrequencyWords](https://github.com/hermitdave/FrequencyWords/blob/525f9b560de45753a5ea01069454e72e9aa541c6/content/2018/ro/ro_50k.txt), după [normalizarea listei locale](vendor/ro/NOTICE.md). Am numărat de câte ori un cuvânt apare pe primul loc sau între primele trei variante după indicarea tuturor grupurilor sale.

| Gruparea testată | Prima variantă | Între primele trei |
|---|---:|---:|
| Trei grupuri alfabetice | 1.234 | 2.027 |
| Patru grupuri după GazeSpeak, cu diacritice | 1.885 | 2.645 |
| AĂÂBCD / EFGHIÎJKL / MNOPQR / SȘTȚUVWXYZ | 1.996 | 2.742 |
| Aceleași patru grupuri cu prioritățile din aplicație | **1.979** | **2.734** |

Primele trei rânduri folosesc doar ordinea din listă. Ultimul include expresiile și cuvintele uzuale din setările inițiale. Câteva cuvinte coboară în listă pentru ca expresiile familiare să fie mai ușor de ales. De exemplu, „Vreau apă” și „să” au același cod. Ambele se văd după ↓ ↑.

Acesta este un test al ambiguității pe cuvinte deja prezente în dicționar. Aceeași listă a servit la alegerea grupării și la evaluare. Fiecare formă a fost numărată o singură dată. Rezultatele nu estimează frecvența cuvintelor din conversațiile familiei, precizia camerei sau viteza unei persoane. Lista provine din subtitrări și poate conține nume, greșeli, cuvinte străine sau expresii nepotrivite.

### Câte gesturi cere un cuvânt

| Cuvânt | Tastatura clasică | Scriere rapidă |
|---|---:|---:|
| vreau | 17 | 2 |
| apă | 9 | 4 |
| bine | 16 | 3 |
| dor | 26 | 4 |
| mama | 32 | 5 |
| muzică | 19 | 7 |
| mulțumesc | 18 | 7 |

Exemple calculate dintr-un mesaj gol, cu setările inițiale, până la introducerea cuvântului. Pentru tastatura clasică am încercat traseul mai scurt prin listă, cu selecția fiecărei litere sau a unei completări disponibile. În modul rapid am verificat primele trei sugestii după fiecare gest. Am inclus gestul de acceptare și, dacă a fost cazul, pe cel de deschidere a variantelor. De exemplu, **↓ scurt și ↑ ținut** scriu „vreau”.

Am exclus timpul de citire, revenirea la mijloc, erorile, calibrarea și rostirea. Un gest scurt și unul lung valorează fiecare o acțiune în tabel. La setările inițiale pragurile sunt 0,4 s și 1,1 s. Calculul se poate reproduce cu `node tools/compare-writing.mjs`.

## Prima probă în familie

1. În **Încearcă fără cameră**, probați „Vreau apă”, corectarea cu ← ținut și o expresie proprie adăugată din reglaje.
2. Cu camera pornită, verificați separat dacă fiecare direcție este recunoscută și dacă repausul rămâne neutru. Dacă se fac alegeri când doar citește, măriți durata gestului scurt din **Reglaje și expresii → Scriere rapidă**.
3. Lăsați-l să aleagă ce vrea să scrie. Urmăriți unde apar ezitări, corecturi sau oboseală. Dacă dorește să comparați timpii, activați **☰ Funcții → Măsurători** și încercați aceleași mesaje în ambele moduri. Măsurarea include pauzele și se încheie la **Rostește**. Datele de măsurare nu includ textul mesajului.

Testele făcute în proiect folosesc gesturi simulate. Confortul, pragurile potrivite și viteza reală se pot afla doar împreună cu persoana care scrie.
