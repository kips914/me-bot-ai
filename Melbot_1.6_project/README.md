# Мелбот 1.6 — Android project

## Сборка в Android Studio
1. Распакуй архив.
2. Открой папку `Melbot_1.6_project` в Android Studio как проект.
3. Дождись синхронизации Gradle (нужен интернет для загрузки Android Gradle Plugin и SDK).
4. Выбери **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
5. APK появится в `app/build/outputs/apk/debug/app-debug.apk`.

Требования: JDK 17, Android SDK Platform 35, Gradle 8.9 (Android Studio обычно управляет сборкой сама).

## Сборка из терминала
Если Gradle уже установлен и настроен Android SDK:

```sh
./build.sh
```

## Сервер
В `app/src/main/assets/index.html` задан адрес API:
`https://melbot-cloud-api.timakasaev10.workers.dev`

Поле адреса сервера в окне входа скрывается, пользователь вводит только логин и пароль. Если адрес API изменится, замени значение `window.SERVER` в `index.html`.

Исходник Cloudflare Worker находится отдельно в `backend/worker.js`. Android-сборка его не разворачивает.

## Важно
- В архив намеренно не включены старый APK и файл `key.jks` с паролем. Debug APK подписывается временным debug-ключом Android SDK.
- Для обновления уже установленного приложения поверх старой версии нужна подпись тем же release-ключом, которым была подписана установленная версия. Debug APK может потребовать удалить старую установку перед установкой.
- Медиа `.webm`, HTML, CSS и JavaScript исходного приложения сохранены.
