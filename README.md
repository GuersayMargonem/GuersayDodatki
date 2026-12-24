# Margonem NI – Panel dodatków by GuerSay

Alarm obecności, powiadomienia Discord, podsumowanie walk, przypomnienia i ważność przedmiotów w jednym panelu.

## Instalacja

1. Zainstaluj rozszerzenie [Tampermonkey](https://www.tampermonkey.net/).
2. [Zainstaluj panel](https://raw.githubusercontent.com/GuersayMargonem/GuersayDodatki/main/panel.user.js) i potwierdź w Tampermonkey.
3. Odśwież grę.

## Pliki

`panel.user.js` to mały plik główny. Resztę Tampermonkey pobiera sam przez `@require`.

| Plik | Co zawiera |
|---|---|
| `panel.user.js` | nagłówek Tampermonkey i uruchomienie panelu |
| `src/core.js` | ustawienia i funkcje pomocnicze |
| `src/ui.js` | wygląd, ikony, wspólne kontrolki |
| `src/alarm.js` | alarm obecności |
| `src/e2.js` | Powiadomienia Discord (E2, herosi, wrogowie) |
| `src/fight.js` | podsumowanie walk |
| `src/remind.js` | przypomnienia |
| `src/expiry.js` | ważność przedmiotów |
| `src/update.js` | sprawdzanie aktualizacji |
| `src/shell.js` | okno panelu |

Pliki ładują się w kolejności z nagłówka i widzą się przez wspólny obiekt `window.MGA`.

## Nowa wersja

1. `node release.js 4.1.1` – ustawia numer w `@version` i we wszystkich linkach.
2. Wyślij zmiany na GitHub.
3. Od razu utwórz tag (Release) o tym samym numerze: `4.1.1`. Bez niego linki `@require` nie zadziałają.
