# Реле для iPhone и iPad

Телефон → `46.x.x.x:443` (внешний адрес домашнего роутера; адрес — в `relay.env`) → Keenetic, проброс WAN 443 → Mac `:2443` → sing-box (VLESS + Reality) → `socks 127.0.0.1:5555` (ssh-туннель во Франкфурт, launchd `com.morr.ssh-tunnel`) → интернет.
Российские сайты и Reddit уходят из дома напрямую, остальное — через туннель. Реле запускается руками и живёт ровно
столько, сколько работает: сон Mac держит `caffeinate`, без launchd-демона и без правки `pmset`.

## Файлы

| Файл | Что в нём | В git |
|---|---|---|
| `relay.json.tmpl` | конфиг сервера с плейсхолдерами `{{…}}` | да |
| `relay.env` | ключи: приватный/публичный ключ Reality, `short_id`, `RELAY_UUID_<устройство>` для каждого устройства, `RELAY_SERVER` | **нет** (`.gitignore`) |
| `../bin/relay` | всё остальное: рендер конфига, запуск, профили, мониторинг | да |
| `~/Library/Caches/relay/` | готовый конфиг, pid, кэш наборов правил | вне репозитория |
| `~/Library/Logs/relay/sing-box.log` | лог: кто подключился, под кем, куда и через какой выход | вне репозитория |

`~/.config/sing-box` — симлинк на этот каталог (`do_symlink`, `config_dirs`).

## Команды

| Команда | Что делает |
|---|---|
| `relay up` / `down` / `status` | запуск под `caffeinate -i -s` / остановка / состояние; перед запуском проверяет туннель 5555 и свободный порт 2443 |
| `relay selftest` | поднимает свой экземпляр на 2444 и клиента на 1080: exit IP, `ya.ru` и Reddit напрямую, GitHub в туннель, чужой UUID отклонён и записан в лог |
| `relay hairpin` | из домашней сети достучаться до реле через внешний адрес — то, что делает телефон дома по Wi-Fi |
| `relay who` | кто подключен прямо сейчас: IP → оператор/AS, `⚠` для всего, что не `RELAY_ALLOW` и не RU |
| `relay log [N]` | по соединению в строке: время, откуда, под кем, куда, через какой выход; отказы — с причиной |
| `relay profile <устройство>` | клиентский профиль для sing-box MT (iOS); в логе подключения подписаны именем устройства |
| `relay add <устройство>` | новое устройство со своим UUID (`iphone-andrey` ↔ `RELAY_UUID_IPHONE_ANDREY`); работающее реле перезапускается |
| `relay rotate <устройство>` | новый UUID устройству (потерян телефон), затем `relay down && relay up` и новый профиль |
| `relay init` | создать `relay.env` с новыми ключами, если файла нет |
| `relay check` | отрендерить конфиг и прогнать `sing-box check` |
| `relay geo IP…` | гео-lookup с кэшем (`ip-api.com`, напрямую, мимо прокси) |

## Настройка с нуля

1. `brew install sing-box`, `./do_symlink` (создаст `~/.config/sing-box`).
2. `relay init`; в `relay.env` вписать `RELAY_SERVER=<внешний адрес роутера или имя KeenDNS>`.
3. Keenetic (веб-интерфейс или CLI): закрепить за Mac адрес `192.168.1.125`
   (`ip dhcp host <mac> 192.168.1.125`), правило `ip static tcp ISP 443 192.168.1.125 2443`, `system configuration save`.
   Порт 443 на самом Mac занят `puma-dev`, поэтому реле слушает 2443 — наружу смотрит именно 443.
4. `relay selftest` → `relay up` → `relay hairpin`.
5. Для каждого устройства (`relay init` создаёт `iphone` и `ipad`; другие — `relay add iphone-andrey`):
   `relay profile <устройство> > ~/Desktop/relay-<устройство>.json` → AirDrop → sing-box MT → импорт профиля.
   В настройках туннеля SFI включить «Exclude local network» (AirDrop, AirPlay, админка роутера); kill switch
   (`includeAllNetworks`) и On Demand — по вкусу. Отдельные профили для «дома» и «снаружи» не нужны: hairpin работает.
6. В LTE: включить туннель, открыть 2ip (должен показать адрес во Франкфурте), `ya.ru`, Reddit, банк; на Mac — `relay who`.

## Что в логе значит «чужой»

- `TLS handshake: REALITY: processed invalid connection` — TCP-соединение без ключа Reality (сканер, проборщик,
  `curl` на адрес реле). Для них реле прозрачно показывает `www.microsoft.com`.
- `unknown UUID: …` — клиент с ключом Reality, но с неверным UUID (отозванное устройство).
- `relay who` ставит `⚠`: страна не RU, оператор не из `RELAY_ALLOW` (по умолчанию `AS31133 Beeline VimpelCom ВымпелCom`),
  адрес помечен как hosting/proxy. Первые дни смотри `relay log`, как выглядят твои собственные адреса Beeline,
  и допиши их обозначения в `RELAY_ALLOW`.

## Сменить ключи

- Одно устройство: `relay rotate iphone-andrey` → `relay down && relay up` → новый профиль.
- Всё (Reality-пара, `short_id`, все UUID): удалить `relay.env`, `relay init`, `relay add` для каждого устройства, заново `RELAY_SERVER`, рестарт, новые профили.

## Снять экспозицию

`relay down` — порта больше нет. Навсегда: на Keenetic удалить правило переадресации 443 → 2443.

## Ограничения

- Только TCP: Vision UDP не несёт, клиент режет UDP сразу (QUIC откатывается на TCP; FaceTime и игры по UDP не работают).
- Внешний адрес роутера — DHCP: если он сменится, правится одна строка `RELAY_SERVER` и профили пересоздаются.
  KeenDNS «Прямой доступ» отложен до этого момента.
- Тест скорости Cloudflare отвечает 403 на адрес хостинга — это не поломка.
