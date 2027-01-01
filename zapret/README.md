# zapret — в архиве

На Mac Studio zapret обходил DPI оператора для сайтов из списка (режим `autohostlist`: `tpws` ломал TLS
ClientHello на 80/443, pf заворачивал туда весь трафик непривилегированных процессов). С января 2027 Studio
ходит через TUN-клиент домашнего реле (`bin/relay-client`): иностранное выходит во Франкфурте, рунет идёт
напрямую с реле, и DPI оператора трафик просто не встречает. Под TUN zapret ещё и вредит — его соединения
уходят через en0, и каждая HTTPS-страница виснет, — поэтому он снят (`~/Desktop/zapret-off.sh`, 2027-01-01)
и из машины удалён.

Здесь лежит только то, чего нет ни в одном репозитории:

| Файл | Что в нём |
|---|---|
| `config_custom` | настройки: `MODE_FILTER=autohostlist`, стратегия для 80 и 443, `TPWS_PORTS=80,443`, `DISABLE_IPV6=1` |
| `ipset/zapret-hosts-auto.txt` | список, который zapret выучил сам за время работы (162 домена) |
| `ipset/zapret-hosts-user.txt` | то, что добавлено руками |
| `com.darkware.zapret.plist` | LaunchDaemon: `/opt/darkware-zapret/init.d/macos/zapret start` при загрузке |
| `local.zapret-watchdog.plist`, `zapret-watchdog` | самодельный сторой: раз в 30 секунд поднимал упавший `tpws` и вычищенные якоря pf |

Сам zapret качается заново: это bol-van/zapret **v1.2.12**, собранный на этой машине 14.08.2026 (каталог
назывался `/opt/darkware-zapret`); готовые бинарники — в bol-van/bins. Базовый список `zapret-hosts.txt`
(Re-filter, 1andrevich/Re-filter-lists) ставится вместе с ним.

## Поставить обратно

Клиент реле должен быть выключен: `relay-client stop` (и `relay-client autostart off`, если он не нужен
надолго). Затем:

1. zapret v1.2.12 → `/opt/darkware-zapret` (из исходов `make` по `docs/bsd.md`, либо бинарники из bol-van/bins
   в `binaries/my`), `sudo /opt/darkware-zapret/install_easy.sh`.
2. `sudo cp config_custom /opt/darkware-zapret/config_custom`; списки — в `/opt/darkware-zapret/ipset/`.
3. `sudo cp com.darkware.zapret.plist local.zapret-watchdog.plist /Library/LaunchDaemons/`,
   `sudo cp zapret-watchdog /usr/local/sbin/`.
4. `sudo launchctl bootstrap system /Library/LaunchDaemons/com.darkware.zapret` (при загрузке — сам),
   то же для `local.zapret-watchdog.plist`; в `/etc/sudoers.d/` строка
   `morr ALL=(ALL) NOPASSWD: /opt/darkware-zapret/init.d/macos/zapret` была у установщика.
5. Проверка: `pgrep -x tpws` отвечает, заблокированный без него сайт открывается напрямую.
