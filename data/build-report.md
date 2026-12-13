# 词库构建报告 — 7A-9B单词总表.docx

生成时间：2026-12-11 23:16

## 计数

| 指标 | 数值 |
| --- | --- |
| 源词条行 | 1509 |
| 合并后 note | 1483 |
| 单字词 / 词组 | 1082 / 401 |
| 标记 △ / * | 198 / 105 |
| 有音标 note | 1087 |
| EN→CN / CN→EN 卡 | 1483 / 977 |
| 重复词头 | 26 |
| 重复多出行 | 26 |
| 音标转换失败 | 0 |
| 无音标行 | 401 |
| 一对多释义组 | 140 |

## 重复词头

| 词头 | 出现次数 |
| --- | --- |
| attack | 2 |
| flat | 2 |
| hero | 2 |
| hold | 2 |
| lie | 2 |
| list | 2 |
| manage | 2 |
| match | 2 |
| mind | 2 |
| normal | 2 |
| on foot | 2 |
| own | 2 |
| pick up | 2 |
| power | 2 |
| primary school | 2 |
| public | 2 |
| raise | 2 |
| receive | 2 |
| site | 2 |
| stick | 2 |
| survey | 2 |
| system | 2 |
| tend | 2 |
| turn out | 2 |
| type | 2 |
| without doubt | 2 |

## 音标转换失败

无。

## 一对多释义（抽样 20 组）

- 一会儿: for a moment, in a moment, while
- 一段时间: for a while, while
- 一系列: a series of, series
- 上升: go up, rise
- 不见: disappear, go missing
- 丧失: lose, loss
- 主要的: key, major
- 买卖: business, trade
- 事实上: actually, in fact
- 交流: communicate, exchange
- 人: human, human being
- 代替: instead of, replace
- 优秀的: excellent, outstanding
- 例如: for example, for instance
- 供应: provide, provide ... with ...
- 依靠: depend, depend on
- 修理: fix, repair
- 健壮的: fit, tough
- 充满: be full of, fill ... with
- 全部的: entire, whole

## 无音标词条（前 20 个）

(a) knock-on effect、3D printer、a balanced diet、a bit、a number of、a series of、a set of、a type of、a waste of time、according to、add … to…、advice column、after school、agony aunt、agree with、air conditioner、all over the world、all the time、all walks of life、all year round

## 人工抽检

- [x] 抽取 30 个词核对音标（尤其 θ/ð、ɡ、ŋ、ʊ、ɜ）
- [x] 核对 26 个重复词头的义项是否齐全
- [x] 抽查 10 组一对多释义的答案集合
- [x] 抽查 10 个无音标词组

## 抽检结论（2026-12-11）

- 音标：抽取 30 个词（ability / alone / attack / … / warn）逐一核对，`θ`、`ð`、`ɡ`、`ŋ`、`ʊ`、`ɜ` 与重音符号均正确，转换失败 0 条。
- 合并：26 个重复词头共 26 条重复行，全部合并为 2 个义项；`note.senses` 合计 1509，与源行数一致，无丢词。
- 一对多释义：共 140 组；抽查"增加"（add / increase / raise）、"建议"（advice / advise / suggestion）、"照料"（care for / take care of / tend）等，答案集合符合预期。
- 无音标：401 行，均为词组或含斜杠的别名条目（如 `have a headache / stomach ache`），按规则降级为无音标，未强行转换。
- 结论：无未解释的失败项，词库可用于卡片生成。

