# Voiceover Script (`submission/screen.mp4`)

Total duration: **1:45** (`105 s`). Total spoken words: **179 words** (well under the 230-word limit, every cue fits inside its time slot at 130 words/minute).
Record in **your own voice** (no AI voice).

| Time | Slot (s) | Words | Max @130 wpm | English line (read aloud) | Перевод |
| --- | ---: | ---: | ---: | --- | --- |
| **0:00–0:10** | 10 | 18 | 21 | Before spraying a field, farmers should warn nearby beekeepers. But many owners keep exact hive locations private. | Перед обработкой поля нужно предупредить пчеловодов, но многие скрывают координаты ульев. |
| **0:10–0:18** | 8 | 15 | 17 | Here, a farmer types a simple request into the AI chat: spray tomorrow at two. | Здесь фермер пишет простой запрос в чат с ИИ: обработать завтра в 14:00. |
| **0:18–0:35** | 17 | 28 | 36 | The assistant asks Ada, Tomas, and June one by one. Before each call, a consent card shows what leaves the page: only a five-kilometer cell, date, and time. | Ассистент по очереди спрашивает Эйду, Томаса и Джун. Перед каждым запросом карточка согласия показывает, что уйдёт: ячейка 5 км, дата и время. |
| **0:35–0:48** | 13 | 22 | 28 | Each site answers from its own rules. Ada waits until after sunset. Tomas needs twenty-four hours notice. June is not affected. | Каждый сайт отвечает по своим правилам. Эйда ждёт заката. Томасу нужны 24 часа. Джун не затронута. |
| **0:48–1:00** | 12 | 21 | 26 | Code combines those answers with live Open-Meteo wind data. The zoomed map and day ribbon show the earliest common window. | Код объединяет ответы с прогнозом ветра Open-Meteo. Приближённая карта и лента показывают ближайшее общее окно. |
| **1:00–1:08** | 8 | 15 | 17 | The chat gives one short reply, verified against each site's public terms file. | Чат даёт короткий ответ, сверенный с публичным файлом условий каждого сайта. |
| **1:08–1:22** | 14 | 25 | 30 | Partner code runs in your browser, so hiding a pin in a prompt fails. Ada's site stores only nine coarse cells — no coordinates exist. | Код партнёра работает в браузере, поэтому «спрятать точку в промпте» не работает. На сайте Эйды лежат только девять ячеек — координат нет. |
| **1:22–1:32** | 10 | 18 | 21 | After confirming on Ada's own page, only a notice code returns. Demo notices stay inside this browser. | После подтверждения на странице Эйды возвращается только код. Демо-уведомления хранятся только в этом браузере. |
| **1:32–1:40** | 8 | 15 | 17 | Any beekeeper can generate a conformant site ZIP locally, without uploading hive coordinates. | Любой пчеловод может локально собрать готовый ZIP сайта без отправки координат ульев. |
| **1:40–1:45** | 5 | 9 | 10 | Before You Spray. The product label and law come first. | Before You Spray. Этикетка препарата и закон важнее всего. |

## Merge Your Recording

```bash
bash scripts/mux.sh submission/screen.mp4 path/to/voice.m4a submission/final.mp4
```

`scripts/mux.sh` enforces that the final video is strictly shorter than **1:58** (`118 s`).
