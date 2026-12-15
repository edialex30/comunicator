# Comunicator

Tastatură în română pentru compunerea liberă de cuvinte și fraze. Se deschide direct pe alfabet. Se folosește o singură mișcare la un moment dat.

## Prima utilizare

1. Așază dispozitivul stabil, cu fața spre camera frontală. Apasă **Pornește camera** și permite accesul.
2. Urmărește indicația de pe ecran. Privește înainte, întoarce capul la stânga, apoi la dreapta. Cu capul drept, privește în sus, apoi în jos. Cercul arată cât mai durează fiecare pas.
3. Revino la mijloc. Menține direcția dorită până se schimbă opțiunile, apoi revino la mijloc după fiecare alegere. Poți face pauze între gesturi cât dorești.

Calibrarea rămâne pe dispozitiv. În **Reglaje** o poți reface dacă se schimbă poziția telefonului. Tot acolo poți porni sau opri sunetul și regla durata de la 0,25 la 0,9 secunde. Valoarea inițială este de 0,4 secunde.

Poți exersa imediat, fără cameră, atingând zonele sau folosind săgețile de la tastatură. Se editează același mesaj.

## Cum scrii

Alege zona cu litera dorită. Dacă litera apare singură, alege-o. Dacă apare lângă alte litere, alege grupul mic, apoi litera. Fiecare gest are o singură semnificație, indiferent cât timp menții poziția după alegere.

| Mișcare | Literele din zonă | Alegere directă la pasul doi |
|---|---|---|
| ↑ Ochii în sus | A Ă Â B C D E F | ↑ A sau ↓ E |
| ← Capul la stânga | G H I Î J K L M N O | ↑ I |
| → Capul la dreapta | P Q R S Ș T Ț U | ↑ R sau ↓ T |
| ↓ Ochii în jos | V W X Y Z | ↑ Spațiu sau ← Șterge |

**Cele cinci litere pe fond albastru** se scriu în două alegeri. Celelalte 26 cer trei. Pozițiile rămân fixe pe tot parcursul mesajului. Telefonul scrie doar literele pe care le alegi.

Într-un grup de trei, prima literă se alege spre stânga, cea din mijloc în sus și ultima spre dreapta. Pentru **Ș**, întoarce capul la dreapta, revino la mijloc, mergi din nou spre dreapta pentru **Ș Ț U**, apoi revino și întoarce capul spre stânga pentru **Ș**. Dacă ai deschis grupul mic greșit, privește în jos pentru **Înapoi**. Din oricare dintre cele patru zone inițiale poți reveni la alfabet cu → ↓ fără a scrie nimic.

| Exemplu | Alegeri, cu revenire la mijloc între ele |
|---|---|
| A | ↑ ↑ |
| Ș | → → ← |
| Apă | ↑ ↑ · → ← ← · ↑ ← ← |
| Tata | → ↓ · ↑ ↑ · → ↓ · ↑ ↑ |

**Spațiu** se află la ↓ ↑. **Șterge** se află la ↓ ← și anulează ultima introducere. După reîncărcare șterge câte un caracter.

**Semnele** sunt la ↓ ↓ →. Alege ↑ pentru punct, virgulă și semnul întrebării sau ← pentru exclamare, cratimă și puncte de suspensie. La → găsești **Mesaj nou** cu confirmare și **Pauză**. În pauză doar ↑ reia scrierea. **Oprește camera** oprește captarea.

## Date și funcționare

- Imaginea camerei este analizată local prin MediaPipe. Aplicația nu salvează înregistrări și nu folosește microfonul.
- Ciorna, reglajele și valorile de calibrare sunt stocate în browser. Ciorna se poate vedea la redeschidere de pe același profil. Dacă browserul refuză salvarea, apare un avertisment.
- Tastatura nu încarcă dicționare și nu propune cuvinte sau fraze.
- După încărcarea resurselor și a modelului, aplicația poate funcționa offline. Prima deschidere și prima probă cu camera se fac cu internet.
- Pentru alte detalii vezi [analiza comparativă](ANALIZA.md).

## Dezvoltare

Site static, fără etapă de compilare. Rulează `npm run serve` și deschide [localhost](http://localhost:8765/). Browserul permite camera pe localhost sau pe o adresă HTTPS. Pe telefon este necesară o versiune servită prin HTTPS.

Rulează `npm test` pentru suitele de teste. `tests/keyboard.test.js` verifică traseele celor 31 de litere, corectarea, calibrarea și semnalele simulate. Timpii reali și confortul trebuie verificați pe dispozitivul folosit.

Interfața pornește din `js/app.js`. `js/keyboard.js` gestionează alfabetul și editarea, iar `js/camera.js` leagă calibrarea și camera de aceleași patru direcții. Modulele experimentale anterioare nu se încarcă în aplicație și nu intră în lista offline. La publicare actualizează versiunea din `js/config.js` și `sw.js` împreună.
