# Project Studio Design

Официальный сайт независимого проекта о дизайне, технологиях и знаниях. Это не сайт агентства и не описание компании.

Публичные разделы: главная, о проекте, шесть направлений, продукты, публикации, медиа и контакты. Панель `/admin/` меняет тексты, публикации и площадки только после отдельной настройки Cloudflare. До этого сайт остаётся набором статических страниц.

## Технологии

- Страницы: HTML, CSS и JavaScript без сборщика интерфейса.
- Шрифты Geist и Geist Mono, лицензия SIL Open Font License. Подробности в `assets/fonts/NOTICE.txt`.
- Публикация: Cloudflare Pages, каталог вывода — корень репозитория, команда сборки не нужна.
- Серверная логика: Cloudflare Pages Functions в каталоге `functions/`.
- Контент после настройки: Cloudflare D1. Изображения: Cloudflare R2.
- Вход в панель: Cloudflare Access. Пароля, токена и секретного ключа в репозитории нет.

Исходные тексты лежат в `content/` и `site.config.json`. Команда `node tools/build.mjs` собирает из них публичные HTML, `sitemap.xml` и `robots.txt`.

## Локальный запуск

Нужен Node.js 22 или новее.

```bash
node tools/build.mjs
node tools/check.mjs
node tools/cms-check.mjs
```

Просмотр статических страниц:

```bash
python -m http.server 8765
```

Сайт открывается по адресу `http://127.0.0.1:8765/`. Для этого просмотра не нужны D1, R2 и Cloudflare Access: страницы уже лежат в репозитории.

На Cloudflare Pages без этих ресурсов публичные адреса тоже отдают статические файлы. Запросы к `/admin/` и `/api/` отклоняются, потому что Access не настроен. Панель не принимает пароль с сайта.

Поле `origin` в `site.config.json` остаётся пустым, пока нет окончательного домена. На Pages абсолютные canonical, Open Graph и sitemap берутся из адреса запроса.

## Cloudflare

Порядок создания базы, бакета и Access записан в `CLOUDFLARE-SETUP.txt`. В этом файле нет секретных значений. Переменные `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` и `ADMIN_EMAIL` задаются в Dashboard и в репозиторий не кладутся.
