# Plan: ett register för moddens spelfunktioner (fabriker, stationer, stackar, djurhandlare ...)

Skriven 2026-12-08 efter ett samtal med Lars. Inget av detta är byggt eller provat i spelet.

## Bakgrund

Det kommer många specialfunktioner: fabriker, restauranger, mackar, verkstäder, köp- och säljstationer, silos, flytgödsel- och torrgödselstack, djurhandlare. Beslutet från 2026-11-22
gäller fortfarande: husappen får inga fler *byggnadstyper* för specialbyggnader (PLAN_BUILDER). Det här är inte nya byggnadstyper. Det är **funktioner** i moden (PLAN_MOD, PLAN_MALLAR):

- **Utseende** = byggnader (inredningstyperna i `kinds/`) och rekvisita från modelleraren. Ingen spellogik.
- **Funktion** = spelobjekt i moden: placeable-typ, specialiseringar, noder och XML.

En fabrik, en mack eller en stack är alltså en funktion man lägger på valfritt utseende.

## Problemet idag

En funktion är utspridd på minst fyra ställen (läget 2026-12-08):

- `SHARED` (och `GAME_TYPES`) i `editor/kinds/gameobjects.mjs`: scen, startvärden, placeable-typ, specialiseringar.
- `SHARED_GROUPS` och `OBJECT_TYPES` i `editor/objects.mjs`: vilka objekttyper som hör ihop, namn och hjälptext.
- `NAMES`, `MOD_GROUPS`, `PLACEABLE_TYPES` i `lib/modObjects.mjs`: namn i gränssnittet, grupper, typval.
- en egen `kinds/*.mjs` för scenen (`grainintake`, `fuelpump`, `palletshop`, `vehicleshop`).

Varje ny funktion (stacken i PLAN_GODSELSTACK är den första) rör alla fyra. Med tio funktioner blir det svårt att hålla ihop, och en glömd rad ger en funktion som syns i
ena listan men inte i den andra.

## 1. Funktionsregistret

**En modul per spelfunktion** i `editor/functions/`, registrerad i `functions/index.mjs` (som `kinds/index.mjs`, med gränssnittet dokumenterat där). En modul innehåller allt om funktionen:

- `id`, `name` (engelska, `t()`), `category`, `hint`.
- `types`: objekttyperna den äger (boxarna), med storlek, gräns och hjälptext (flyttas från `OBJECT_TYPES`).
- `gameType` och `specializations`: spelets egen placeable-typ, eller `null` när moden definierar en.
- `scene(c)`: noder och XML; `defaults(p)`: var objekten hamnar från början; `parts`: de noder som vrids med objektet (`turnNodes`).
- `variants`: presets inom funktionen (vilka fill types, pris, utseende); se avsnitt 2.
- `warnings(objects, posts)`: varningar; aldrig spärrar (PLAN_MOD).
- `conflicts`: vad den inte tål ihop med i samma placeable.

`SHARED`, `SHARED_GROUPS`, `MOD_GROUPS`, `NAMES` och `PLACEABLE_TYPES` härleds sedan ur registret i stället för att skrivas för hand. En modul importerar bara `i3d.mjs` och layouthjälpare, aldrig
`model.mjs` (som kinds).

## 2. När är något en ny modul och när en variant

Samma test som i PLAN_STATIONS, nu på funktioner:

- Får den **egen `<placeable type>` eller egna specialiseringar** i spelet? Ja: ny modul.
- Köper eller säljer den bara andra varor (andra fill types, pris, utseende)? Nej: variant (preset eller attribut) i samma modul.

Preliminär indelning, att kontrollera mot spelfilerna:

| Funktion | Modul | Anmärkning |
|---|---|---|
| Sovplats, verkstad, bilhandlare, pallbutik | finns (`SHARED`) | flyttas in oförändrade |
| Spannmålsintag, mack, säljstation, köpstation | `sellingStation` / `buyingStation` | varianter efter varor och pris |
| Silo | egen | har lager (`storage`); mål att kontrollera |
| Fabrik (produktion) | `productionPoint` | in- och utflöden |
| Restaurang | variant av säljstation eller fabrik | se öppna frågor |
| Torrgödselstack | `manureHeap` | PLAN_GODSELSTACK, första nya |
| Flytgödselstack/tank | egen eller silovariant | okänt |
| Djurhandlare | egen | okänt |
| Djurgårdar (höns, kor, får) | finns i `kinds/modframe.mjs`, `editor/mod/yard.mjs` | flyttas in sist, om alls |

## 3. Gränssnittet: kategorier

Spelobjekt läggs till på modens sida (`/mods/[id]`, DESIGN.md "Editor pages") under kategorier, med antal på flikarna enligt DESIGN.md:

- Djur (höns, kor, får, djurhandlare)
- Köp och sälj (säljstation, köpstation, mack, intag, silo)
- Produktion (fabrik, restaurang om den är en)
- Tjänster (sovplats, verkstad, bilhandlare, pallbutik)
- Lager (torrgödselstack, flytgödsel)

Kategorin är en egenskap i modulen, inte en egen kod. Val mellan namngivna alternativ är tabbar (DESIGN.md), aldrig en rullista.

## 4. Kombinationer

Spelet tillåter en av varje specialisering per placeable. `sharedPlaceable` bygger redan en egen mod-typ med flera specialiseringar när en mod har flera funktioner. Registret lägger till:

- `conflicts` per modul (två av samma, eller sådant spelet inte tål ihop) som **varning**, aldrig spärr.
- Allt som blandar funktioner i en placeable markeras "inte provat i spelet" i PR:en, som i dag.

## 5. Steg (TDD)

1. **Ren omstrukturering, ingen ny funktion.** Registret och de sex befintliga grupperna flyttas in. Test först: ett test som låser nuvarande export (`shared-objects.test.mjs`, `mod-placeable-type.test.mjs`,
   `mod-export.test.mjs`) och en jämförelse av filerna före och efter, byte för byte (som guldtesterna). Samma export före och efter är kravet.
2. **De härledda listorna**: `PLACEABLE_TYPES`, namn och grupper kommer ur registret; test att varje modul har namn, kategori och minst en objekttyp.
3. **Kategorierna i gränssnittet** (`t()`, `sv.json`, ljust/mörkt läge, 400 px bredd).
4. **Första nya funktionen**: torrgödselstacken enligt PLAN_GODSELSTACK (dess steg 1–3 hamnar då i registret i stället för i `SHARED`).
5. **Nästa funktioner** en i taget, varje med eget test och en rad i ARCHITECTURE.md ("what is not tried in the game").
6. **Dokumentation**: ARCHITECTURE.md (ett stycke "Function registry"), den här planen markeras med vad som är gjort.

## 6. Inte provat i spelet

Hela planen gäller kod och struktur; spelets XML ändras inte i steg 1–3. Funktionerna som kommer i steg 4 och framåt har sina egna "inte provat"-listor.

## 7. Öppna frågor (Lars)

- **Restaurang:** Lars tror att den köper varor och därmed liknar en fabrik. Är den bara en säljstation (köper varor, ger pengar, inget mer) är den en variant av `sellingStation`; tar den emot varor och gör något av
  dem är den en `productionPoint`. Kan bara avgöras mot spelfilerna (`data/placeables`, `sdk/xmlDoku/placeableTypes.xml` på Windows-sidan; de finns inte i pod:en): finns det en restaurangmall att utgå från?
- **Specialiseringar för fabrik, silo, flytgödsel och djurhandlare** är okända och ska läsas ur `placeableTypes.xml` innan respektive modul skrivs.
- **Ska djurgårdarna flyttas in i registret** (steg 5) eller ligga kvar som de är? De har en egen väg i `modframe.mjs` med djurantal och staket; planen antar att de ligger kvar tills vidare.
- **Mapp eller katalog:** `editor/functions/` (nytt) eller i `editor/kinds/`? Planen antar en ny mapp, så att `kinds/` fortsätter betyda "inredningens utseende".

## Läget

- Gjort 2026-12-08: steg 1 (registret, #207), steg 2 (en exportmodul per funktion, #208), steg 3 (kategorierna som flikar med antal på modsidan; inte sedd i webbläsare). Kvar: steg 4 (stacken) och framåt.
- Gjort 2026-12-08: steg 4, torrgödselstacken som första nya funktion (`functions/manureheap.mjs`, kategori Storage; inte provat i spelet).
- Gjort 2026-12-13: flytgödseltanken (`functions/liquidmanure.mjs`, kategori Storage, spelets `siloExtension`; mallen från `.uploaded/liquidManureTanks`; inte provat i spelet). Kvar: bastanken med egna stationer, och en look från en prop.
