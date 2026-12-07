# Pimpi – TikTok-cicajáték

## Indítás

Node.js 20 vagy újabb szükséges. A projekt gyökerében:

```powershell
npm install
npm start
```

Nyisd meg a http://127.0.0.1:3000/ címet. A „Rózsa tesztelése” gomb ténylegesen hozzáad egy etetést minden nyitott megjelenítőhöz. A TikTok-kapcsolat állapota a helyi vezérlőknél és a terminálban látható. Böngészőforráshoz használd a http://127.0.0.1:3000/?stream címet, amely elrejti a vezérlőket; távoli címen a vezérlők automatikusan rejtettek. A 9:16-os képet az animáció tölti ki, ajándékküldésre utaló felirat vagy ikon nélkül. Live Studio esetén szükség lehet az eredeti mintában leírt Cloudflare-alagútra.

A TikTok-felhasználónév és a `mockMode` a `minta\config.json` fájlból származik. Alternatívaként a felhasználónév a `PIMPI_TIKTOK_USERNAME` környezeti változóval felülírható. TikTok nélküli helyi teszt:

```powershell
$env:PIMPI_MOCK_MODE = '1'
npm start
```

A port alapértelmezésben 3000; a `PIMPI_PORT` környezeti változóval módosítható. Másik alkalmazás nem használhatja ugyanazt a portot. Beállításváltoztatás után indítsd újra a szervert.

## Működés

A 000 után a három alapág egyike véletlenül választva, sorrendben fut le, majd újra 000 következik. A Rose (TikTok ID: 5655) elindítja az etetést, a rózsák darabszáma nem halmoz evési ciklusokat. Az aktuális GIF végén a hozzá tartozó feeding.01 vezeti be az etetést, majd a feeding.02 legalább egyszer előre lefut. Amíg az utolsó rózsa óta nem telt el három másodperc, az evés visszafelé, majd előrefelé ismétlődik. Három másodperc csend után az aktuális mozgás befejeződik; ha éppen visszafelé játszik, utána még egyszer előre is lefut. Ezután a feeding.03 visszavezeti a cicát a 000-ra. A visszatérés közben érkező újabb rózsák a 000 után új etetést indítanak.

Ha az aktuális GIF-hez nem tartozik etetés, a rózsa vár a következő megfelelő alap GIF végéig. A jelenlegi fájlokban a három ág utolsó elemének nincs etetése. A lejátszás a GIF-fájlokban megadott időzítést használja. Új vagy módosított GIF-ek bemásolása után a szervert újra kell indítani, a böngészőoldalt pedig frissíteni.

Minden megnyitott böngésző külön játssza le az animációt, ezért a megjelenítők nem feltétlenül képkockára szinkronok. Csak az oldal megnyitása után érkező rózsákat kapják meg: frissítéskor a helyi etetési állapot törlődik, hosszabb kapcsolatkimaradás alatt az események elveszhetnek. A GIF-ek nagyok, az első betöltés vagy lassú gép késleltetheti az átmenetet. A tesztgomb csak közvetlen helyi kérésből működik.

Alagúton keresztül az eseménykapcsolat rövid válaszokkal automatikusan újranyílik, hogy a pufferelő közvetítők is továbbítsák az ajándékokat. Az újrakapcsolódáskor legfeljebb az utolsó 10 másodperc és 1000 esemény pótolható; hosszabb kimaradásnál ajándékok elveszhetnek.

## Hangok

A nyávogás a v1.003 szájmozgásához igazodik; a hosszabb hangot gyorsított, hangmagasság-megtartó lejátszás rövidíti. A dorombolás az alapanimációkban 20% eséllyel, változó időpontban indul, rózsára azonnal leáll. Evéshang szól, amikor a cica a tálhoz ér, az oda-vissza evés közben folyamatosan, majd a tál elhagyásakor elhallgat. Az időzítés a látható mozgáshoz közelítő, és a GIF betöltési vagy böngészős késése befolyásolhatja.

Ha a böngésző tiltja az automatikus hanglejátszást, a képen megjelenő „Hang engedélyezése” gombra kell kattintani. A Live Studio böngészőforrásában az automatikus lejátszást és a forrás hangját is engedélyezni kell, szükség esetén a forrással interakcióba lépve. Élő adás előtt külön teszteld ezt a Live Studióban. Minden nyitott oldal külön hangot játszik le; a dupla hang elkerülésére némítsd a nem használt tesztoldalakat.

Az evés oda-vissza lejátszásához GIF-et támogató WebCodecs ImageDecoder szükséges, például aktuális Chromium-alapú böngészőben, localhoston vagy HTTPS-en. Más böngészőben az alkalmazás hibát jelez, ha az etetés nem dekódolható. Élő adás előtt a Live Studio böngészőforrásában is próbáld ki.

A szerver a GIF-ek végtelen ismétlését a böngészőnek küldött másolatban kikapcsolja, így várakozáskor az utolsó képkocka marad látható; az eredeti fájlok nem változnak. A váltásokat rövid áttűnés enyhíti, az etetés után a 000-ra hosszabb áttűnés történik. A v1.003.feeding.03 utolsó képe eltérő képkivágású, mint a 000 első képe; az áttűnés ezt enyhíti, de teljesen sima váltáshoz egyező kivágású GIF szükséges.

A TikTok-csatlakozó nem hivatalos, és külső Euler Stream aláíró szolgáltatást használ. Az oldal működése vagy a tesztgomb nem bizonyítja az élő események megérkezését: külön élő próba szükséges. Ellenőrizd a TikTok feltételeit és az adásra vonatkozó szabályokat; részletek a minta README-jében.

Ha a cica élő rózsára nem reagál, a szerver termináljában ellenőrizd a kapcsolat állapotát és a `TikTok-ajándék érkezett, azonosító:` sort. A rózsa azonosítója 5655; feldolgozásakor `Rózsa érkezett` is megjelenik. Ha nincs ajándéksor, a csatlakozott állapot ellenére az élő esemény nem érkezett meg; ha más azonosító látható, az eseményt nem rózsaként ismerte fel. A hiányzó sorozatazonosítót a szerver jelzi; ilyenkor az ismétlődő események külön reakciót válthatnak ki. Kódmódosítás vagy beállításváltoztatás után indítsd újra a szervert.

## Tesztek

```powershell
npm test
```
