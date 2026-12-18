<!-- Пак модов Claude Code: метр контекста, кэш и лимиты, кликабельные пути к файлам. Установка одной командой. -->
<div align="center">

# 🧠 Claude Context Meter

**Пак модов для Claude Code: видно, сколько занято контекста, сколько осталось лимитов, а пути к файлам в ответах кликабельны.**

Работает везде, где есть Claude Code: терминал · VS Code · Cursor · Claude Desktop

![Claude Code](https://img.shields.io/badge/Claude%20Code-mods-d97757?style=flat-square)
![Mods](https://img.shields.io/badge/модов-3-4ea1ff?style=flat-square)
![Platforms](https://img.shields.io/badge/Windows%20·%20macOS%20·%20Linux-3fb68b?style=flat-square)

</div>

---

## ⚡ Установка одной командой

**Windows** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/Ven1dy/Claude-context-meter-plugin/main/install.ps1 | iex
```

**macOS / Linux / Git Bash**:

```bash
curl -fsSL https://raw.githubusercontent.com/Ven1dy/Claude-context-meter-plugin/main/install.sh | bash
```

Что делает установщик:

1. Находит Claude Code: в `PATH` или внутри расширения VS Code, Cursor или Windsurf. Если не находит, ставит его официальным установщиком.
2. Подключает этот репозиторий как маркетплейс плагинов.
3. Ставит все моды в пользовательскую область `~/.claude`. Терминал, VS Code и Desktop читают одну и ту же папку, поэтому моды появятся везде.
4. Переносит настройки старой установки. Если моды раньше были подключены папками через `CLAUDE_CODE_PLUGIN_DIRS` в `~/.claude/settings.json`, их параметры из `pluginConfigs` (например, `ttlMinutes=60`) передаются в новую установку, а старые записи убираются, чтобы моды не загружались дважды. Чужие записи установщик не трогает. Прежний файл остаётся рядом копией `settings.json.bak-*`.

После установки перезапустите Claude Code.

<details>
<summary><b>Другие способы установки</b></summary>

Внутри Claude Code (в терминальной сессии):

```text
/plugin marketplace add Ven1dy/Claude-context-meter-plugin
/plugin install context-meter@claude-context-meter-plugin
```

Из оболочки, по одному моду:

```bash
claude plugin install context-meter --marketplace Ven1dy/Claude-context-meter-plugin
```

В Claude Desktop, где `/plugin` недоступна: кнопка **+** рядом с полем ввода → **Plugins** → **Add marketplace** → `Ven1dy/Claude-context-meter-plugin` → **Add plugin**.

</details>

---

## 🧩 Что внутри

| Мод | Что делает | Команды |
|---|---|---|
| **context-meter** | Полоса над полем ввода: сколько процентов контекста занято и сколько добавило последнее сообщение. Открывает панель с разбивкой по категориям (как `/context`) и историей прироста по сообщениям. При 30% показывает предупреждение и играет звук. Кнопки `/compact` и `/clear` | `/context-history` |
| **session-pulse** | Сколько ещё проживёт кэш промпта и сколько израсходовано лимитов (5 часов и неделя). Перед тем как кэш остынет, показывает кнопки «Подогреть», «Авто», «Сжать» и «Где мы» (короткий пересказ работы от Haiku) | — |
| **file-links** | Пути к файлам в ответах агента становятся кликабельными ссылками; вне папок сессии — ссылка на полный путь (VS Code), под ответом кнопки «⧉» копируют путь; в VS Code путь отдельной строкой - рамка с кнопками «Відкрити» и «Копіювати» | — |

## ⚙️ Настройка

Посмотреть параметры мода и изменить их:

```bash
claude plugin configure session-pulse
```

| Мод | Параметр | По умолчанию | Описание |
|---|---|---|---|
| session-pulse | `ttlMinutes` | `5` | Сколько минут живёт кэш. Если у аккаунта часовой кэш, поставьте `60` |
| file-links | `linkStyle` | `percent` | `percent` или `angle`: как кодировать пробелы в ссылках |

Задать значение сразу при установке:

```bash
claude plugin install session-pulse@claude-context-meter-plugin --config ttlMinutes=60
```

## 🔄 Обновление и удаление

```bash
claude plugin marketplace update claude-context-meter-plugin   # подтянуть новые версии
claude plugin uninstall context-meter                          # удалить один мод
```

## 📝 Заметки

- Старое подключение модов папками установщик убирает сам (см. п. 4 выше). На macOS и Linux для этого нужен `python3`. Без него установщик только предупредит, и дубли придётся убрать из `settings.json` вручную.
- **session-pulse** («Подогреть», «Где мы») отправляет настоящие запросы к модели и расходует лимит.

## 📁 Структура

```text
.claude-plugin/marketplace.json   список модов для /plugin install
plugins/<мод>/                    каждый мод: .claude-plugin/plugin.json, hooks/, types/
install.ps1                       установщик для Windows
install.sh                        установщик для macOS, Linux и Git Bash
```
