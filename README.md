# 7A-9B 单词卡

把《7A-9B单词总表》变成双向单词卡片：英→中认读、中→英拼写、FSRS 间隔复习、错词本、本地存储、PWA 离线可用。纯静态页面，无后端、无账号。

## 目录结构

```
word-cards/
  index.html            应用入口
  css/app.css           移动端优先样式
  js/app.js             会话与三个视图（学习 / 词库 / 统计）
  js/vocab.js           词库加载与 note→card 派生
  js/fsrs.js            FSRS 调度（四档评分、间隔预览）
  js/grading.js         归一化、答案集合、近似判定、提示
  js/queue.js           每日队列（复习优先、单元交错、上限）
  js/storage.js         localStorage 封装、导出/导入、合并
  data/vocab.json       构建产物（1483 个词条）
  data/build-report.md  构建质量报告与抽检结论
  manifest.webmanifest  PWA 清单
  sw.js                 Service Worker（预缓存、更新不碰数据）
  icons/                应用图标
  test/                 Node 单元测试（node:test）
```

## 构建词库

需要 `python-docx`（已随运行环境提供）。

```powershell
python scripts/parse_vocab.py
```

默认读取 `C:\Users\Ericd\xwechat_files\...\7A-9B单词总表.docx`，也可以指定路径：

```powershell
python scripts/parse_vocab.py --docx "D:\path\to\7A-9B单词总表.docx" --out word-cards\data\vocab.json
```

构建会同时写出 `word-cards/data/build-report.md`。**任何无法识别的行都会让构建以非零码退出**，不会静默丢词。当前结果：1509 行 → 1483 个词条、1483 张 EN→CN、977 张 CN→EN、1087 条音标。

## 本地预览

```powershell
cd word-cards
python -m http.server 8080
```

打开 <http://localhost:8080/>。Service Worker 只在 `https` 或 `localhost` 生效；直接双击 `index.html`（`file://`）也能学，但没有离线缓存。

## 测试

```powershell
# 词库解析（17 个用例）
python -m unittest scripts/test_parse_vocab.py

# 核心逻辑（30 个用例：FSRS、判分、队列、存储、卡片派生）
cd word-cards
node test/all.mjs
```

> 本机沙箱禁止 `node --test` 派生子进程，因此用 `test/all.mjs` 在单进程内导入全部测试。

## 部署

把 `word-cards/` 整个目录上传到任意静态托管即可（GitHub Pages、Gitee Pages、对象存储、Nginx）。没有构建步骤，也不需要数据库。

- 必须使用 HTTPS（或 localhost），否则 Service Worker 不注册，离线能力不可用。
- 首次打开后，浏览器会把 shell 与 `vocab.json` 缓存到本地；断网刷新仍可复习。
- 更新：替换文件并把 `sw.js` 里的 `CACHE_VERSION` 加一。新版本在下次启动时接管，学习数据（localStorage）不受影响。

## 数据与备份

- 学习数据只存在当前浏览器的 localStorage（`wc:v1:*`），不上传任何服务器。
- **统计 → 数据 → 导出备份** 会下载 `word-cards-YYYY-MM-DD.json`。
- 导入时可选择「合并」（保留两边较新的复习记录）或「覆盖」。
- 换手机、清理浏览器缓存、无痕模式之前务必先导出；无痕模式下页面会提示"数据无法保存"。

## 鸿蒙 / 手机安装

1. 用华为浏览器打开部署地址。
2. 菜单 → 添加到桌面（HarmonyOS 5.0+ 支持；生成快捷方式）。
3. 若浏览器支持完整 PWA，会以独立窗口启动；不支持时功能不受影响，只是少了独立窗口。

## 验证清单

以下已在无头 Chrome（375×812）中验证：

- [x] 手机竖屏 375 px 宽度无横向滚动
- [x] 断网后刷新仍能复习（Service Worker 缓存命中）
- [x] 导出/导入备份：覆盖导入后设置与卡片状态一致
- [x] 键盘 1–4 可评分，空格翻开答案
- [x] PWA 更新：v1→v2 出现"下次打开生效"提示，旧缓存清理，localStorage 保留

仍需真机确认：

- [ ] 华为浏览器"添加到桌面"后从图标打开，功能完整
- [ ] iOS Safari 加入主屏幕后连续使用一周不被系统清理

## 已知限制

- 没有例句与配图；编码层主要靠音标、单元和提示。
- 释义一对多时接受同义答案，答完揭晓课本目标词；近似拼写需人工确认。
- 数据不跨设备同步，只支持手动导出/导入。
- 音标由旧字体映射还原，未覆盖字符会留空而不是猜。
