# Losování studentů – varianta A: Kolo štěstí

Webová aplikace pro učitele: náhodný výběr studenta ke zkoušení. Čisté HTML, CSS a JavaScript – žádné knihovny, žádný build.

**Vzhled varianty A:** světlé UI, 3 sloupce (studenti | kolo + výsledek | historie), oranžový akcent, písma Inter + Space Grotesk, animace = rotující kolo (`conic-gradient`). Na mobilu se sloupce skládají pod sebe.

## Jak spustit

Otevři `index.html` dvojklikem v prohlížeči (Chrome, Edge, Firefox, Safari). Internet není nutný (bez něj se jen použije systémové písmo).

Volitelně přes lokální server: `python -m http.server` ve složce a pak <http://localhost:8000>.

## Soubory

| Soubor | Obsah |
|---|---|
| `index.html` | struktura stránky |
| `style.css` | vzhled, světlý/tmavý režim přes CSS proměnné |
| `app.js` | veškerá logika (state, storage, render, draw, animace, audio) |
| `students.csv` | ukázkový import (10 fiktivních jmen) |

## Funkce

- Přidání studenta (Enter / tlačítko), odebrání (×); prázdná jména a duplicity (bez ohledu na velikost písmen) se ignorují
- Hromadné vložení (jedno jméno na řádek) a import z CSV (oddělovač `,` nebo `;`, první sloupec = jméno, hlavička se přeskočí)
- Počty „v losování / vyřazeno“, vyřazení = přeškrtnuté jméno (klik na jméno vyřadí / vrátí)
- Losování jen z nevyřazených, animace kola; během ní je tlačítko zablokované
- Velký výsledek (`aria-live`) a zvýraznění v seznamu
- „Vyřadit z losování“ + volba „automaticky vyřazovat vylosované“
- Historie (pořadí, jméno, čas, otázka), nejnovější nahoře
- Reset losování s potvrzením (vrátí vyřazené, smaže historii)
- Více tříd (přepnutí, přidání, přejmenování, smazání), každá má vlastní studenty, historii i otázky
- Losování maturitní otázky společně se studentem
- Délka animace 1–8 s, zvuky (tikání, gong) lze vypnout
- Světlý/tmavý režim (výchozí podle systému, volba se ukládá)
- Celá obrazovka: zobrazí se jen kolo, velký výsledek a tlačítko Losovat
- Zkratky: **mezerník** = losovat, **F** = celá obrazovka
- Přístupnost: skutečná tlačítka a `<label>`, `aria-live`, kontrast ≥ 4,5:1, respektuje `prefers-reduced-motion` (animace se přeskočí)

## Jak funguje náhodné losování

Funkce `randomIndex(n)` v `app.js` vrací číslo 0 až n−1:

1. `crypto.getRandomValues` dá náhodné 32bitové číslo (kvalitnější než `Math.random`).
2. To se zmenší na rozsah 0…n−1 zbytkem po dělení (`%`).
3. Aby nebyly některé indexy o trochu pravděpodobnější (tzv. *modulo bias*), čísla nad největším násobkem n se zahodí a losuje se znovu.
4. Bez `crypto` se použije `Math.random()`.

Vítěz se určí **hned na začátku** losování; animace se k němu jen „dotočí“ (kolo se zastaví přesně na jeho výseči). Každý nevyřazený student má stejnou šanci.

## Jak funguje ukládání (localStorage)

Celý stav (třídy, studenti, historie, nastavení, volba motivu) je jeden objekt uložený jako JSON pod klíčem `losovani-studentu-v1`. Ukládá se po každé změně (`saveState`), při startu se načte (`loadState`). Načtení je v `try/catch` a data se kontrolují (`sanitizeState`) – poškozený obsah aplikaci nerozbije, začne se s prázdnou třídou. Data zůstávají jen v tomto prohlížeči na tomto počítači.
