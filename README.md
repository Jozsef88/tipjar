# TikTok Tipjar

## Egytelefonos Vercel + Euler változat

Ez a változat a JustBudapest Erzsébet téri élő kameraképét és a böngészőből elérhető Euler LIVE WebSocketet használja. A kamerakép felhasználásához és továbbközvetítéséhez szükséges jogosultságokról a felhasználónak gondoskodnia kell. Az élőkép elérhetősége a külső szolgáltatótól függ. Az eredeti kéttelefonos helyi alkalmazás továbbra is rendelkezésre áll az alábbi fejezetek szerint.

1. Az Euler-fiókban hozz létre API-kulcsot, és jegyezd fel az account ID-t. A kulcsot ne tedd forráskódba vagy Gitbe.
2. A Vercel projekt Production környezeti változóihoz add meg: `EULER_API_KEY`, `EULER_ACCOUNT_ID`, valamint egy külön, hosszú és véletlenszerű `TIPJAR_ACCESS_KEY` értéket. A helyi `.env` fájlban jelenleg használt `EUILER_API` név is támogatott; a Vercelben inkább `EULER_API_KEY` néven add meg. A hozzáférési kulcs legalább 32 karakter legyen; generáld jelszókezelővel. Ne használd erre az Euler API-kulcsot.
3. A Vercel-projektben a `npm run build` build készíti a statikus oldalt a `dist` mappába. A `api/token.js` külön Vercel Function. A változók megadása után új deploy szükséges.
4. A telefon böngészőjében nyisd meg a deployolt HTTPS-oldalt: a budapesti élőkép automatikusan elindul. A LIVE indítása előtt add meg a `TIPJAR_ACCESS_KEY` értékét, és nyomd meg a **LIVE kapcsolat indítása** gombot. Az Euler-kulcsot soha ne írd be ezen az oldalon. A hanghoz szükség lehet az indítógomb megnyomására.
5. Indítsd el a TikTok LIVE-ot mobiljáték/képernyőmegosztás módban, és térj vissza az oldalra. Ha nem élőzöl még, a kapcsolat az offline LIVE miatt újrapróbálkozik. A LIVE során ne mutasd a kulcsot: a vezérlők elrejthetők.

Az API-kulcsot a Vercel szerveroldali környezete kezeli; a böngésző 60 másodpercig érvényes, erre a felhasználóra korlátozott Euler-jogosultságot kap. A hozzáférési kulcs védi a tokenkiadást, de internetre kitett végpontnál a Vercel tűzfalában külön kéréskorlátozás is ajánlott. A projekt és a deploymentek hozzáférését korlátozd.

A `Tesztrózsa` gomb nem vásárol TikTok-ajándékot. A telefonos képernyőmegosztás, a hang TikTokba jutása, valamint a valódi gift-események és az Euler ingyenes csomagjának jogosultságai valós készüléken és LIVE-ban külön ellenőrzendők. Hálózati szünet alatt érkező giftek pótlása nem garantált, és a hiányzó helyi ikon helyett az ajándék azonosítója jelenik meg.

### TikTok LIVE Studio

1. Az új változat telepítése után a LIVE Studio jelenetében adj hozzá egy **Link** forrást. A címe legyen `https://SAJAT-VERCEL-CIM/#studio=HOZZAFERESI_KULCS`, az utolsó rész helyére a `TIPJAR_ACCESS_KEY` értékét írva. Ez a teljes cím titkos: aki megismeri, hozzáférhet az Euler-kapcsolathoz. Ne mutasd képernyőmegosztásban, és ne küldd el másnak. A kulcsot az oldal URL-fragmentumban használja, nem a kérés útvonalában.
2. A Studio-nézet automatikusan indítja a budapesti élőképet, az Euler-kapcsolatot és a városi hangot; vezérlőgombokat nem mutat. A hibák a képen megjelennek. A forrást igazítsd a LIVE vásznához, és a hangkeverőben ellenőrizd a hangot.
3. Ha a Studio böngészőforrása letiltja az automatikus hangot, a városi hangfájl a telepített oldal `/city-ambience.mp3` címéről letölthető és a Studio hangkeverőjében külön médiahangként hozzáadható, ismétléssel. Kerüld a dupla lejátszást. A koppanások automatikus lejátszása a Studio böngészőjének beállításaitól függ, és külön ellenőrizendő.

A LIVE-chatben az önálló `J` vagy `B` üzenet jobbra, illetve balra forgatja a virtuális kameranézetet; a kisbetű is használható. A középső állásban a kép a lehető legnagyobb látószöggel tölti ki a képernyőt; elforduláskor a kivágás szükség szerint módosul, hogy ne látszódjanak üres szélek. Álló képen a vízszintes forrás két oldala nem fér el egyszerre. A WebGL-alapú perspektivikus vetítés simán fordul, de nem forgatja a fizikai kamerát, nem hoz létre valódi mélységet, és az eredeti képen kívülre nem lát. A tipjar a helyén marad. A chatparancsokhoz működő Euler-kapcsolat kell; valódi LIVE-ban külön ellenőrizendők. Az élőképen enyhe élesítés és színjavítás van, ami új részleteket nem hoz létre. Ha a WebGL nem támogatott vagy leáll, az oldal jelzi a hibát, és az eredeti képet mutatja.

A városi háttérhang [szegvari budapesti utcai felvétele](https://freesound.org/people/szegvari/sounds/523184/), CC0 licenccel. Nem a kamera saját hangja, hanem külön, ismétlődő felvétel. A korábbi Euler-kapcsolati hiba és a valódi ajándékok fogadása továbbra is valós LIVE-ban ellenőrzendő.

Helyi build ellenőrzése: `npm run build`. A `.env` fájlt a `.gitignore` és a `.vercelignore` is kizárja; a Vercelbe ne töltsd fel.

Két Android telefonhoz készült, helyi hálózaton futó első verzió. A kamerás telefon képe WebRTC-n jut a LIVE-ot indító telefon böngészőjébe; a számítógép továbbítja a TikTok gift eseményeket. A korsóban az ikonok 2D fizikával ütköznek; a túlcsorduló ajándékok kiesnek a képből.

## Előkészületek

Node.js 22 vagy újabb ajánlott. A projekt mappájában:

```powershell
npm install
```

## HTTPS Cloudflare-alagúttal

Teszteléshez a Cloudflare Quick Tunnel nyilvános, ideiglenes HTTPS-címet ad; nem kell tanúsítványt telepíteni a telefonokra. A cím új alagút indításakor változik, és az ingyenes gyors alagútra nincs rendelkezésre állási garancia.

Az első PowerShell ablakban a projekt könyvtárából indítsd a szervert:

```powershell
$env:TIPJAR_PORT = '3107'
npm start
```

Az alapértelmezett TikTok-fiók `@jozsefsido553`. TikTok nélküli teszthez indítás előtt állítsd be a `$env:TIPJAR_MOCK_MODE = '1'` változót. Az alagúthoz ne legyenek beállítva a `TIPJAR_TLS_KEY` és `TIPJAR_TLS_CERT` változók. A szerver által kiírt helyi cím végéről jegyezd fel a `#` utáni hozzáférési kulcsot.

Egy második PowerShell ablakban indítsd az alagutat:

```powershell
& 'C:\cloudflare\cloudflared.exe' tunnel --no-autoupdate --url http://127.0.0.1:3107
```

A cloudflared által kiírt `https://...trycloudflare.com` cím végére írd a `#` jelet és a szerver hozzáférési kulcsát. Ezt a teljes címet nyisd meg a két telefonon és a vezérlő számítógépen. A kulcs szerverújraindításkor megváltozik. Az alkalmazás és az alagút is maradjon futva.

Az alagút az oldalt és az eseményeket nyilvános interneten teszi elérhetővé; a teljes kulcsos cím hozzáférést ad a kamerakapcsolathoz és a vezérléshez, ezért kezeld titokként. A Cloudflare közvetíti az oldal és az üzenetek forgalmát. A kameravideó WebRTC-n közvetlenül a telefonok között próbál kapcsolódni, nem az alagúton megy; a két telefon legyen ugyanazon a Wi-Fi-n. Ha a hálózat az eszközök közti kapcsolatot tiltja, a kamera nem fog megjelenni.

## Alternatíva: helyi HTTPS tanúsítvánnyal

Telefonos kamerához HTTPS kell, olyan tanúsítvánnyal, amelyet az Android böngésző elfogad. Az egyszerű helyi HTTP-s indítás csak számítógépes tesztelésre való. Egy lehetséges megoldás a [mkcert](https://github.com/FiloSottile/mkcert): telepítsd a számítógépre, majd a saját helyi IP-címeddel készíts tanúsítványt:

```powershell
mkcert -install
New-Item -ItemType Directory -Force certs
mkcert -key-file certs\local-key.pem -cert-file certs\local.pem localhost 127.0.0.1 192.168.1.100
```

A `192.168.1.100` helyére a számítógép tényleges Wi-Fi-s IP-címe kerüljön. A mkcert gyökértanúsítványát (`mkcert -CAROOT`, azon belül `rootCA.pem`) a két Androidon is telepíteni és megbízhatóvá kell tenni; a konkrét lépések Android-verziónként eltérhetnek. A **rootCA-key.pem fájlt soha ne másold át vagy oszd meg**. Androidon egyes böngészők vagy készülékek nem fogadják el a felhasználó által telepített CA-t; ilyenkor megfelelően megbízható HTTPS-végpont szükséges.

## Indítás

Ugyanabban a PowerShell ablakban:

```powershell
$env:TIPJAR_TLS_KEY = 'certs\local-key.pem'
$env:TIPJAR_TLS_CERT = 'certs\local.pem'
npm start
```

A szerver kiírja a helyi címeket és az ideiglenes hozzáférési kulcsot. A teljes, `#` utáni kulcsot is tartalmazó címet nyisd meg a számítógépen és mindkét telefonon, ugyanazon a Wi-Fi-n. Ne oszd meg a címet másokkal; a kulccsal hozzá lehet férni a kamera- és vezérlőkapcsolathoz. Csak megbízható helyi hálózaton használd.

1. Az egyik telefonon válaszd a **Kamerás telefon** nézetet, és indítsd el a kamerát. Az oldal maradjon nyitva.
2. A másik telefonon válaszd a **LIVE megjelenítő** nézetet, és engedélyezd a hangot. Indítsd a TikTok LIVE képernyőmegosztását, majd térj vissza a megjelenítőre.
3. A számítógépen a **Vezérlő és teszt** nézetben küldhetsz tesztrózsákat vagy 250 különféle tesztajándékot. Ezek nem valódi TikTok-ajándékok. Valódi ajándékhoz elindított LIVE és aktív TikTok-kapcsolat kell.

Egyszerre csak egy kamerás és egy megjelenítő oldal lehet aktív. Másik azonos szerepű oldal nem szakítja meg automatikusan a meglévőt: ha át akarod helyezni a szerepet, az új oldalon válaszd az **Átvétel ezen az eszközön** gombot, vagy zárd be a régi oldalt.

A vezérlő és a szerver naplója jelzi, ha egy teszt- vagy TikTok-ajándék megérkezett, és amikor a megjelenítő visszaigazolta az átvételét. Az átvétel nem bizonyítja, hogy az animáció és a TikTok-közvetítés látható; azt a képen is ellenőrizd. Korábbi eseményeket a vezérlő nem jelenít meg.

A kamerás telefon csak képet küld, hangot nem. Az élő hangot a TikTokot futtató telefon mikrofonja veheti fel. A koppanás hangja a megjelenítő böngészőjében szól; hogy ezt a TikTok képernyőmegosztása átveszi-e, telefononként külön ellenőrizendő. A visszhang elkerülésére teszteld a hangerőt és a telefonok elhelyezését.

TikTok nélküli teszthez állítsd be a `TIPJAR_MOCK_MODE` változót `1` értékre; a valódi kapcsolathoz távolítsd el (`Remove-Item Env:\TIPJAR_MOCK_MODE`). Másik fiók szükség esetén a `TIPJAR_USERNAME` változóval adható meg. A TLS-változók elhagyásával helyi HTTP-s teszt indítható. Másik porthoz állítsd be a `TIPJAR_PORT` változót. A környezeti változók megváltoztatása után indítsd újra a szervert.

## Korlátok

- A TikTok-csatlakozó nem hivatalos, az Euler Stream aláíró szolgáltatását használja, ezért változások, limitek vagy hálózati hiba esetén megszakadhat. Ellenőrizd a szolgáltatási és TikTok-feltételeket. A csatlakozott állapot önmagában nem bizonyítja, hogy ajándékesemények érkeznek.
- A program a gift esemény képazonosítóját a `gifts` mappa fájljaival próbálja párosítani. Hiányzó kép esetén az azonosító látszik helyettesítőn, és hiba jelenik meg; nem garantált, hogy minden TikTok-ajándékhoz rendelkezésre áll kép.
- A gift sorozatok ismétlődéseit a minta alapján szűri. Hiányzó sorozatazonosítónál naplózott figyelmeztetés mellett duplikáció lehetséges.
- A szerver a futás idejére tárolja az eseményeket, így a megjelenítő újrakapcsolódásakor pótolhatók. Szerverújraindításkor az állapot elveszik; TikTok-kapcsolatkimaradás alatt nem garantálható minden ajándék megérkezése.
- Egy kamerás és egy megjelenítő telefon támogatott. Hosszabb vagy nagyon aktív LIVE alatt a sok fizikai objektum és az eseményelőzmény lassulást vagy magas memóriahasználatot okozhat.

## Tesztek

```powershell
npm test
```
#   t i p j a r  
 