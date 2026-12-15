# Comunicator

Tastatură în română pentru compunerea liberă de cuvinte și fraze. Se deschide direct pe alfabet. Se folosește o singură mișcare la un moment dat.

## Prima utilizare

1. Așază dispozitivul stabil, cu fața spre camera frontală. Apasă **Pornește camera** și permite accesul.
2. Urmărește indicația de pe ecran. Privește înainte, întoarce capul la stânga, apoi la dreapta. Cu capul drept, privește în sus, apoi în jos. Cercul arată cât mai durează fiecare pas.
3. Revino la mijloc. Menține direcția dorită până se schimbă opțiunile, apoi revino la mijloc după fiecare alegere. Poți face pauze între gesturi cât dorești.

Calibrarea rămâne pe dispozitiv. În **Reglaje** o poți reface dacă se schimbă poziția telefonului. Tot acolo poți porni sau opri sunetul și regla durata de la 0,25 la 0,9 secunde. Valoarea inițială este de 0,4 secunde.

Poți exersa imediat, fără cameră, atingând zonele sau folosind săgețile de la tastatură. Se editează același mesaj.

## Cum scrii

| Mișcare | Grup pe alfabet |
|---|---|
| ↑ Ochii în sus | A Ă Â · B C D · E F G |
| ← Capul la stânga | H I Î · J K L · M N O |
| → Capul la dreapta | P Q R · S Ș T · Ț U V |
| ↓ Ochii în jos | W X Y Z · spațiu, ștergere și semne |

**O literă** se scrie din trei alegeri. Pentru **Ș**, alege grupul P–V cu capul spre dreapta, apoi S Ș T tot spre dreapta, apoi Ș spre stânga. Literele rămân în aceleași poziții chiar dacă se schimbă sugestiile.

**Un cuvânt sugerat** se scrie din două alegeri. Alege grupul în care îl vezi, apoi privește în sus pentru a-l introduce. Dacă dorești altceva, continuă să alegi literele. Completarea respectă începutul scris și adaugă un spațiu.

Încearcă aceste exemple pornind de fiecare dată de la un mesaj gol.

| Text | Alegeri, cu revenire la mijloc între ele |
|---|---|
| Vreau apă | → ↑ · ↑ ↑ |
| Vreau să ascult muzică | → ↑ · → ↑ · ← ↑ |
| Am nevoie de ajutor | ↑ ↑ · ← ↑ · ↑ ↑ · ↑ ↑ |
| Zar, literă cu literă | ↓ ↓ ↑ · ↑ ← ↑ · → ← → |

**Spațiu** se află la ↓ ↑. **Șterge** se află la ↓ ← și anulează ultima introducere, inclusiv o completare întreagă. După reîncărcare șterge câte un caracter. Dintr-un grup deschis poți reveni la alfabet urmând opțiunea **Înapoi**. După prima alegere de grup ajungi acolo cu ↓ ↓.

**Semnele** sunt la ↓ ↓, apoi stânga pentru punct, virgulă și semnul întrebării. La dreapta găsești celelalte semne, **Mesaj nou** cu confirmare și **Pauză**. În pauză doar ↑ reia scrierea. **Oprește camera** oprește captarea.

## Date și funcționare

- Imaginea camerei este analizată local prin MediaPipe. Aplicația nu salvează înregistrări și nu folosește microfonul.
- Ciorna, reglajele și valorile de calibrare sunt stocate în browser. Ciorna se poate vedea la redeschidere de pe același profil. Dacă browserul refuză salvarea, apare un avertisment.
- Sugestiile folosesc câteva continuări uzuale în română, cuvintele din mesajul curent și un [dicționar local cu 20.000 de forme](vendor/ro/NOTICE.md). Lista provine din subtitrări și poate conține greșeli. Alegerea finală îi aparține întotdeauna celui care scrie.
- După încărcarea resurselor și a modelului, aplicația poate funcționa offline. Prima deschidere și prima probă cu camera se fac cu internet.
- Pentru alte detalii vezi [analiza comparativă](ANALIZA.md).

## Dezvoltare

Site static, fără etapă de compilare. Rulează `npm run serve` și deschide [localhost](http://localhost:8765/). Browserul permite camera pe localhost sau pe o adresă HTTPS. Pe telefon este necesară o versiune servită prin HTTPS.

Rulează `npm test` pentru suitele de teste. `tests/keyboard.test.js` verifică scrierea, predicțiile, corectarea, calibrarea și semnalele simulate. Timpii reali și confortul trebuie verificați pe dispozitivul folosit.

Interfața pornește din `js/app.js`. `js/keyboard.js` gestionează alfabetul și completările, iar `js/camera.js` leagă calibrarea și camera de aceleași patru direcții. Modulele experimentale anterioare nu se încarcă în aplicație și nu intră în lista offline. La publicare actualizează versiunea din `js/config.js` și `sw.js` împreună.
