# Plan: torrgödselstack (manureHeap) i en mod

Skriven 2026-12-07 efter ett samtal med Lars. Inget av detta är byggt eller provat i spelet.

## Bakgrund

Kartappen (fs25map-creator) har en egen "bunker" (`ownheap:manure`, `internal/ownheap/ownheap.go`) som råkade hamna där. Den hör hemma här. Lars vill dessutom kunna göra en
egen stack som rekvisita (modelleraren) och få den att fungera i spelet.

Det kartappen redan har kommit fram till (hämtat från dess kod 2026-12-07, inget av det verifierat i spelet):
- Typen är spelets `manureHeap` (mall: `data/placeables/brandless/manureHeap`). Fylltypen är `MANURE` (vår `filltypes.mjs` har ingen `SOLIDMANURE`), kapacitet 4 000 000 l vid 9,6 × 14,6 m.
- XML: `<manureHeap node capacity isExtension="true" needsBarn="false">` med `<area>` (tip area + activationTrigger), `<clearArea>` och `<loadingStation>` (en `loadTrigger` för
  `MANURE`, 2000 l/s). Dessutom `clearAreas`, `levelAreas`, `indoorAreas`, `testAreas`, `tipOcclusionUpdateAreas`, `ai/updateAreas`, `triggerMarkers` (markerIconLoad), `hotspots` (LOADING) och `infoTrigger`.
- i3d-trädet måste ha spelets ordning, för XML:en pekar med index-sökvägar (`i3dMappings`). Rot `manureHeap`: clearAreas, levelAreas, indoorAreas, testAreas, tipOcclusionUpdateAreas,
  manureHeap (loadingTrigger, loadingTriggerAINode, loadingTriggerMarker, tipArea/Start/Width/Height, activationTrigger, clearAreaStart/Width/Height, infoTrigger), visuals, collisions.
- Triggers: group `0x20000000`; mask `0x40000000` (loading), `0x110000` (activation, info). Kollision: `collision` group `0x1034` mask `0xfffffbff` + UserAttribute `collisionHeight`; `tipCollision` och
  `tipCollisionWall` group `0x8` mask `0x1`. Formerna ska vara inline-`IndexedTriangleSet` med `meshUsage="256"` (externa `.shapes` gav ingen fungerande fysik i kartappens vattenplan).
- Ingen synlig hög och inga fill planes är gjorda. Hur en riktig hög (fill plane, `SOLIDMANURE`) ska göras är inte undersökt.

## 1. Modellen: stacken är ett spelobjekt, utseendet är fritt

Följer PLAN_MALLAR och PLAN_MOD: byggnader och rekvisita har ingen spellogik, det har moden. Därför:

- **Spelobjektet `heap`** (ny grupp `manureheap` i `SHARED`, `kinds/gameobjects.mjs`, och i `SHARED_GROUPS`/`OBJECT_TYPES` i `objects.mjs`) är en box i modens plan (x, z, y, w, d, h, turn). Allt spelet behöver härleds
  ur den: tip area, activation-trigger, clear- och level-areor, info-yta och loading-trigger på ena kortsidan (kartappen: +x, vänder med `turn` via `turnNodes`). Måtten följer kartappens formler
  (areor 0,2 m utanför väggarna, 5 m på lastsidan, kapacitet proportionell mot ytan).
- **Utseende, två val** (en inställning på objektet, `look`):
  1. `bunker`: betonggolv och tre väggar (3 m), inbyggd i exporten, med kollisionen (`collision`, `tipCollision`, `tipCollisionWall`).
  2. `prop`: moden lägger inget synligt själv. Lars ritar stacken som rekvisita i modelleraren och lägger den som post; objektet ligger över den. Knapp "Fit to prop" sätter boxen
     till postens gränser (`boundsOf`/`footprint` i `modPlan.mjs`). Moden skriver bara tip-golvet och tip-väggarna som kollision och triggers; rekvisitans egen form är bara bild.
- **Placeable-typ**: ny rad i `PLACEABLE_TYPES` (`lib/modObjects.mjs`): `{id: "manureheap", group: "manureheap", gameType: "manureHeap", name: "Manure heap"}` och `GAME_TYPES.manureHeap = ["manureHeap"]` i `gameobjects.mjs`
  (att spelets typ heter så och vilka specialiseringar den har ska kontrolleras mot `sdk/xmlDoku/placeableTypes.xml` på Windows-sidan; kartappen skriver bara `type="manureHeap"`).
- Spelet tillåter ett `<manureHeap>` per placeable: samma regel som sovplatsen (ett objekt, varning om fler).

## 2. Steg (TDD: test först, i den ordningen)

1. **Spelobjektet och dess nodträd** (`kinds/manureheap.mjs`, i stil med `grainintake.mjs`): `heapScene(c)` ger noder i spelets ordning plus XML-blocket; `heapDefaults(p)`. Test i `shared-objects.test.mjs`-stil:
   nodordningen, att varje `i3dMappings`-sökväg pekar på rätt nod (kartappens `TestMappingsMatchTheTree`), filtermaskerna, kapacitet vid 9,6 × 14,6 m = 4 000 000.
2. **Modens export**: gruppen kopplas in i `modExport.mjs`/`modframe.mjs` via `sharedScene`; typen via `placeableOf`/`typeChange` (test i `mod-placeable-type.test.mjs`-stil). Bunkerns geometri som inline-shapes.
3. **Sidan** `/mods/[id]`: objektet i trädet och i 3D-planen (`modPlan.mjs`/`modView.mjs`), val av `look`, "Fit to prop", `t()` på alla texter, `sv.json`, DESIGN.md "Editor pages". Varningar: två stackar; stack i en mod med djur (se öppna frågor).
4. **Prop-varianten**: knappen "Fit to prop" och en exempelstack i modelleraren (inget kod-krav i modelleraren utöver att en rekvisita kan vara lågt hög och öppen på ena sidan).
5. **Dokumentation**: ett stycke i `ARCHITECTURE.md` ("Manure heap in a mod", med vad som inte är provat), en rad här när det är gjort, och `docs/API.md` om kartappen ska läsa den.
6. **Kartappen** (eget arbete i det projektet, inte här): ta bort `internal/ownheap/` m.m. (de ställen den själv listade: `pipeline.go:1145–1158`, `server/projects.go`, `server.go:117`, `ownfences.go`,
   `local.go`, `boundary_test.go`, `web/project.html`) först när stacken går att få härifrån som `mod:<id>` (`Edits.Placeables`) via `game-mod.zip`.

## 3. Inte provat i spelet (markeras så i PR:erna)

- Allt i spel-XML:en och nodträdet ovan (kartappens egen bunker är bara testad mot XML och trädstruktur).
- Att stacken tar emot gödsel från djur, att tip area och lastning fungerar, att väggarna har kollision.
- Att spelet följer en `ReferenceNode` till en rekvisita som utseende för en `manureHeap`, och att en stack utan kollision från rekvisitan beter sig rätt.

## 4. Öppna frågor (Lars)

- **Bunker först, eller direkt en riktig hög?** Rekommendation: bunker (har en känd mall), sedan rekvisita-varianten. En synlig hög (fill plane) och `SOLIDMANURE` kräver att vi först läser mallens i3d i spelet.
- **Stack i en mod med djur:** gården har redan en `<storage>` för gödsel (`editor/mod/yard.mjs`). Ska stacken kunna ligga i samma placeable som en djurgård (då är den troligen ett spelets `isExtension`), eller bara i en egen mod? Planen
  antar egen mod med en varning vid blandning.
- **Namn i gränssnittet:** "Manure heap" (spelets) eller "Solid manure stack"? Planen antar "Manure heap".
- **Kollision för rekvisitan:** ska moden skriva tip-väggar och golv även när utseendet är en rekvisita, eller bara triggers? Planen antar bara golv, och att Lars lägger kollisionen i rekvisitan om han vill ha den.

## Läget 2026-12-08 (Lars bestämde)

- **Bunker först** (ingen synlig hög, ingen `SOLIDMANURE`); stacken får ligga i samma mod som andra byggnader (och som en djurgård, med en varning att det inte är provat); utseendet är en *post*, vilken som helst
  (en byggnad eller en rekvisita, de är likadana poster i moden), och moden skriver då bara tip-golvet och triggers, väggarnas kollision kommer från postens egen. "Fit to prop" heter "Fit to post".
- **Gjort (steg 4 i PLAN_FUNKTIONER, inte provat i spelet):** funktionen `manureheap` i registret (kategori Storage), spelobjektet `heap`, bunkern med nodträd, kollision och XML, varningen vid djurgård, tester. Se ARCHITECTURE.md "Manure heap".
- **Gjort (2026-12-08, inte provat i spelet):** "Fit to post": stackens `look` är id:t på en post, boxen läggs på postens gränser (vriden som posten), och moden skriver då bara tip-golvet och triggers. Se ARCHITECTURE.md "Manure heap".
- **Gjort (2026-12-09, efter Lars prov i spelet: ingen textur, ingen synlig fyllning; inte provat igen):** spelets betongmaterial på bunkern, golvet i marknivå, och bunkern med en fyllnivå-förhandsvisning i modsidans vy. Se ARCHITECTURE.md.
- **Kvar:** att provas i spelet, den synliga högen, och att ta bort `internal/ownheap/` i kartappen (eget jobb där).

