# 家园家具规划器

输入手上已有的家具数量，勾选想种的树苗，自动算出还需要补哪些家具。

## 用法

直接用浏览器打开 `dist/index.html`，不需要服务器、不需要联网。

## 开发

```bash
npm install
npm test          # 跑全部测试
npm run build     # 生成 dist/index.html
```

`src/data.js` 由 `build/gen-data.mjs` 从 `raw.json` 和 `1.json` 生成，不要手工编辑。改了源数据跑一次 `npm run build` 即可。

`npm test` 必须是不带参数的 `node --test`。写成 `node --test test/` 会被 node 当成模块路径解析并报错。

## 规则

游戏规则（等级阈值、达标语义、属性轴结构）与设计取舍见
`docs/superpowers/specs/2026-07-28-家园家具规划器-design.md`。

要点：

- 六项属性数值直接相加，阈值 **10 / 50 / 100 / 200** 对应 2/3/4/5 级，1 级无下限
- 要求是「达到即可，可以超」
- 已有家具**不一定都要摆**——每件都带负属性，求解器会自己决定哪些不摆

阈值中的 2/4/5 级线尚未完全锁死（严格区间 1~10、91~100、171~200，取的是上沿这个保守值）。
页面「高级设置」里可以直接改这四个数。

## 实现要点

- 求解用整数规划（`javascript-lp-solver`），不要换回穷举搜索——穷举在 10 件以上会爆炸
- `javascript-lp-solver` 必须是 1.x，0.4.x 的入口依赖 node 的 `fs`/`child_process`，打不进浏览器包
- 家具**不能按属性值去重**，石灯和荷盆属性相同但是两件不同家具
- 求解跑在 Web Worker 里，主线程 20 秒超时后终止它
