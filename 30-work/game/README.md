# 30-work/game

《辋川八日》规则引擎、卡牌数据与校验工具。纯 JavaScript（ES Module），无第三方依赖，Node 18+ 与现代浏览器通用。

## 目录

| 路径 | 内容 |
|---|---|
| `engine/rng.js` | 规格书 14.5 的 xorshift32 随机数与种子派生 |
| `engine/engine.js` | 规则引擎：开局、晨起、六个基础行动、全部技巧/器物/天气、成景计分、日末、守恒检查、合法动作枚举 |
| `engine/bot.js` | 对局机器人（规则式 `greedy` / 推演式 `mc`），只使用玩家可见信息 |
| `data/v1.0/` | 由规格书 v1.0 第 3–9 章整理的 `cards.json`、`rules.json` |
| `data/v1.1/` | v1.1 修订数据，改动见 `10-plan/辋川八日_v1.1_设计修订说明.md` |
| `data/fixtures/playthrough_v1.0.json` | 第 12 章固定八日案例（牌序由叙述反推重建） |
| `tools/build_data.js` | 生成以上全部数据（数据唯一来源，不要手改 JSON） |
| `tools/validate_spec.js` | 结构校验 + 固定八日回归 + 边界用例 |
| `tools/simulate.js` | 批量模拟，比较版本、器物和策略 |

## 常用命令

```sh
node tools/build_data.js
node tools/validate_spec.js
node tools/simulate.js 1000            # 规则式机器人，每器物 1000 局
node tools/simulate.js 200 mc 3        # 推演式机器人，较慢（约 5 分钟）
PATCH='{"rules":{"modes":{"standard":{"score":28,"poems":5}}}}' node tools/simulate.js 500
```

`PATCH` 会叠加在 v1.1 上作为第三列，用于快速试数值，不改动正式数据。模拟结果写入 `90-tmp/T001_规则引擎与数值模拟/`。

## 引擎接口

- `makeEngine(cards, rules)` 返回引擎对象。
- `createRun({ seed, mode, setup })` 开局。`setup.mulligan(s)` 返回要换的意象，`setup.pickEquip(s, display)` 返回开局器物，`setup.chooser` 用于晨起选择。
- `perform(s, action, chooser)` 执行一个动作。动作格式与 `legalActions(s)` 返回值一致；非法动作抛出 `RuleError`，状态不变。
- `endDay(s, chooser)` 结束今日。
- `chooser` 负责动作内部的后续选择：`pickSeen`、`pickDiscard`、`pickView`、`pickRefresh`、`pickTrace`、`pickSketch`、`fangyouInvite`、`endDiscard`。界面层实现同一组接口即可接入。

## 尚未实现

- 存档、读档、命令幂等（`expected_revision`）、提交失败回滚。
- 附录 B 的 69 个用例中，目前自动化了结构类、固定回归和约 10 个边界用例。
