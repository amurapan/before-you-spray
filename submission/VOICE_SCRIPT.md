# Voiceover Script (`submission/screen.mp4`)

Total target length: **1:42** (under 1:45, well below the 2:00 challenge limit).
Record in **your own voice** (no AI voice). Speak calmly, with short pauses at each cue.

| Time | English line (read aloud) | Произношение трудных слов | Перевод |
| --- | --- | --- | --- |
| **0:00** | Before you spray a field, you should warn nearby beekeepers. | *«бифо́р ю спре́й э филд, ю шуд во́рн ни́эрбай би́киперс»* | Перед обработкой поля нужно предупредить соседних пчеловодов. |
| **0:04** | Minnesota's agriculture department recommends checking hives within two to three miles. | *«минесо́таз агрика́лчер дипа́ртмент… ха́йвз»* | Минсельхоз Миннесоты советует проверять ульи в пределах 2–3 миль. |
| **0:08** | But who do I ask — and where are the hives, if owners keep them private? | *«ху ду ай аск — энд уэ́эр ар зе ха́йвз… пра́йвит»* | Но кого спрашивать — и где ульи, если владельцы скрывают точку? |
| **0:12** | This is Before You Spray. It runs on four separate websites. | *«фо́р се́парэт уэ́бсайтс»* | Это Before You Spray. Он работает на четырёх отдельных сайтах. |
| **0:17** | Clicking Check without AI shows three consent cards — Ada, Tomas, and June. | *«кансе́нт кардз — Э́йда, То́мас энд Джун»* | Нажатие «Проверить без ИИ» показывает три карточки согласия — Эйда, Томас и Джун. |
| **0:23** | Nothing leaves this page until I allow each card. Only a grid cell, date, and time are sent. | *«о́унли э грид сел, дэйт, энд тайм»* | Ничего не уходит со страницы до согласия. Отправляются только ячейка сетки, дата и время. |
| **0:30** | Ada allows evening spraying after sunset. Tomas needs twenty-four hours notice. | *«са́нсэт… туэ́нти-фо́р а́уэрз но́утис»* | Эйда просит вечером после заката. Томасу нужны 24 часа предупреждения. |
| **0:38** | June's block is farther east, so she returns not affected. | *«фа́рзер ист… нот афе́ктид»* | Зона Джун восточнее, поэтому приходит ответ «не затронута». |
| **0:44** | Our code combines those rules with live Open-Meteo wind data and updates the day ribbon instantly. | *«о́упэн-ме́тео… дэй ри́бэн»* | Код объединяет правила с живым прогнозом ветра Open-Meteo и сразу пересчитывает ленту суток. |
| **0:55** | Why not just tell an AI agent to hide the coordinates? Because partner code runs in my browser. | *«коо́рдинэтс… пра́йвэт»* | Почему нельзя просто «спрятать координаты в агенте»? Код партнёра работает прямо в моём браузере. |
| **1:03** | So on Ada's site there are no coordinates at all — only a three-by-three block of five-kilometer cells. | *«сри-бай-сри блок… файв-кило́митер селз»* | Поэтому на сайте Эйды координат нет вообще — только блок 3×3 из ячеек по 5 км. |
| **1:15** | When I pick a window and send a notice, Ada's own window confirms it and returns just a code. | *«конфёрмз ит энд ритёрнз джаст э ко́уд»* | Когда я выбираю окно и отправляю уведомление, окно Эйды подтверждает его и возвращает только код. |
| **1:22** | In this demo, notices stay in this browser — no message goes to a real person. | *«де́мо… но́у ме́сэдж го́уз ту э риэл пёрсэн»* | В этом демо уведомления остаются в браузере — реальному человеку ничего не уходит. |
| **1:28** | With Make your own bee site, any beekeeper can build a compliant ZIP locally without uploading a point. | *«кампла́йэнт зип ло́укали»* | В «Создай свой сайт пчеловода» любой может собрать готовый ZIP локально без отправки точки. |
| **1:38** | Before You Spray. Ask the beekeepers — without asking where the bees are. The product label and local law come first. | *«зис из бифо́р ю спре́й… ло́укал ло́ кам фёрст»* | Before You Spray. Спрашивайте пчеловодов — не спрашивая, где пчёлы. Этикетка препарата и местный закон важнее всего. |

## Recording Tips
- Use your phone voice memo or laptop mic in a quiet room.
- Export as `voice.m4a`, `voice.wav`, or `voice.mp3`.
- Merge with `submission/screen.mp4`:
  ```bash
  bash scripts/mux.sh submission/screen.mp4 path/to/voice.m4a submission/final.mp4
  ```
- `scripts/mux.sh` checks that the final file is strictly shorter than **1:58** (118 seconds).
