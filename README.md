# Лабораторная работа № 6. Вариант 21

**ФИО:** Фирсов Георгий Олегович
**Группа:** БАС2303
**Вариант:** 21 — «Разные заказы с одинаковой суммой»

[Отдельный отчёт по работе](./report.pdf)

## Запуски GitHub Actions

Заполнить после выполнения трёх отдельных push-коммитов А, Б и В.

| Этап | Коммит | GitHub Actions |
| --- | --- | --- |
| А. Исходный запуск | `f36ce65` | [Открыть запуск А](https://github.com/GeorgeFirsov/TestingLab6/actions/runs/50862771623) |
| Б. Контролируемое падение | `c2912ac` | [Открыть запуск Б](https://github.com/GeorgeFirsov/TestingLab6/actions/runs/50865805360) |
| В. Восстановление | `40b86ee` | [Открыть запуск В](https://github.com/GeorgeFirsov/TestingLab6/actions/runs/50868823407) |

## Среда и локальный запуск

- Playwright Test: `1.66.0`.
- CI-образ: `mcr.microsoft.com/playwright:v1.66.0-noble`.
- Браузер: Chromium.
- Стенд: `https://testing.mtuci.tech`.

В GitHub Repository Settings → Secrets and variables → Actions добавьте секреты `STUDENT_NAME` и `STUDENT_GROUP`. Значения не записывайте в исходный код и не выводите в журнал.

Для локального запуска в PowerShell задайте переменные текущего процесса:

```powershell
$env:STUDENT_NAME = "Фирсов Георгий Олегович"
$env:STUDENT_GROUP = "БАС2303"
npm ci
npx playwright --version
npx playwright install chromium
npx playwright test --project=chromium --list
npx playwright test --project=chromium
npx playwright show-report playwright-report
```

## Workflow

При каждом `push` запускается workflow `Playwright` с двумя заданиями:

- `collect` устанавливает зависимости, выводит версии Node.js, npm и Playwright, формирует `tests-list.txt` и публикует его как артефакт на 7 дней.
- `e2e` запускается только после успешного `collect`, устанавливает зависимости и выполняет браузерные тесты в Chromium. Данные студента передаются через секреты репозитория.

Тесты называются T01–T06. В T06 именованные шаги фиксируют две покупки с одинаковой ожидаемой суммой 230000 копеек и разным составом: p02 × 2 и p03 × 1. Каждая покупка идентифицируется по ID, полученному из ответа на создание заказа в текущем запуске.

## Контролируемый эксперимент

В этапе Б изменяется только ожидаемое значение проверки равенства стоимости двух ламп и одного рюкзака в T02. Локатор, действия и тестовые данные остаются прежними. В этапе В исходное ожидание восстанавливается; подтверждённые дефекты магазина могут остаться.
