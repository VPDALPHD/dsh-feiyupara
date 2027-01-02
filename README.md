<div align="center">

<img src="plugin/icon.png" width="88" alt="肥鱼乐园">

# 肥鱼乐园

**在 QQ 里养一条会接梗、会记事的小鱼。想教她怎么聊，点那句话就好。**

V1.0.0（Beta） · Windows 版 DeepSeek Harness 插件 · 作者 **[VPDALPHD](https://github.com/VPDALPHD) 和 [Astra](https://github.com/codex)** · 协助开发 **[Gemini](https://github.com/apps/gemini-code-assist)**

[下载安装包](https://github.com/VPDALPHD/dsh-feiyupara/releases/download/v1.0.0-beta/dsh-feiyupara-1.0.0-beta.zip)　·　[安装与接入](#安装)　·　[提 Issue](https://github.com/VPDALPHD/dsh-feiyupara/issues/new)

</div>

## 聊天窗口就是管理面板

打开「大肥鱼小窝」的「主页」，左边切换好友和群聊，右边就是熟悉的聊天窗口。**点气泡看原因，点头像管记忆，点右上角的「···」调发言频率。** 关掉小窗，刚才那段对话还在眼前。

![主页上的周末摄影小队群聊，顶部显示上下文、记忆和早晚安开关，底部是表情、生图、语音和解析](docs/chat.png)

<sub>截图取自实际插件界面。账号和对话均为演示数据，点击图片可放大。</sub>

### 她为什么接了上一句，却没接下一句？

小满担心下雨，小鲸提议去咖啡店拍雨滴。阿岚接下订座的事，说了句“周五见”，小鲸就安静了。点开两边的气泡，能看到她做出选择的原因，也能当场调整。课堂还预置了两张说话卡，帮她少说套话。

| 点群友的气泡 · 唤醒判断 | 点小鲸的气泡 · 本次思考 |
| --- | --- |
| ![旁听原因与设置该成员回复频率的入口](docs/wake.png) | ![回复说明与添加到课堂按钮](docs/reply.png) |
| 看她为什么旁听，顺手调整她回复这位群友的频率。 | 有句话想教她换个说法？点「添加到课堂」，就能用这句当例子。 |

### 改一个人的称呼，调一个群的节奏

| 点头像，认识阿岚 | 点「···」，调整摄影群 |
| --- | --- |
| ![阿岚的记忆画像，含称呼、关系、群内别称、印象和标签](docs/profile.png) | ![摄影群的发言频率，含主动机会、被动回复、额外续聊和成员设置](docs/rate.png) |
| 同一个 QQ 共用一份画像。称呼、关系和印象随时能改，群里的外号也能单独记。 | 用滑块调主动次数、接话比例和续聊轮数。还可以给指定成员单独设置，其他群照旧。 |

### 聊了这么久，她还记得什么？

点聊天窗口顶部的轮数，展开前情摘要。谁带三脚架、谁看天气、下雨去哪里，一眼就能找回来。想现在整理，点「压缩会话」就行，聊天记录和长期记忆都会保留。

私聊默认 **40 轮、40,000 tokens**，点铅笔可单独调整。群聊固定 **30 轮、30,000 tokens**。会话安静满一小时，用量又超过上限的一半，肥鱼就会趁空闲整理前情。

<p align="center"><img src="docs/summary.png" width="560" alt="会话上下文里的轮数、用量、前情摘要与压缩按钮"></p>

### 想斗图、发语音、画合照？就在输入框上方

表情、生图、语音和链接解析各有入口。可以让她在好友群里斗图，在私聊里发语音。面板会标明哪些设置只对当前会话生效，哪些是全局共用。

<details>
<summary><b>看表情库和生图管理</b> · 自带 155 张 DeepSeek 二创表情和 1 号人设卡</summary>

| 找表情，也能批量整理 | 给角色选服装、补细节 |
| --- | --- |
| ![表情库的搜索、来源筛选、导入和批量选择](docs/album.png) | ![生图人设卡的三视图、人物别名、服装和自设开关](docs/editdraw.png) |

</details>

<details>
<summary><b>看鱼塘首页</b> · 在线状态、收发消息、可用表情和错误日志</summary>

第一次打开，按「入水准备」逐项设置。连上 QQ 后，首页就能看今日活跃时段、模型用量和最近动态。点「去看看」，还可以跟她一起逛 B 站和抖音。

![小鲸的鱼塘，显示在线状态、今日活跃、漫游见闻和最近动态](docs/pond.png)

</details>

## 安装

1. 在 Windows 上安装 [Node.js 24](https://nodejs.org/zh-cn/download) 和 DeepSeek Harness 桌面版（已在 `0.3.0-rc.4` 测试）。启动一次 Harness，配好能聊天的模型，再从系统托盘完全退出。
2. 下载 [dsh-feiyupara-1.0.0-beta.zip](https://github.com/VPDALPHD/dsh-feiyupara/releases/download/v1.0.0-beta/dsh-feiyupara-1.0.0-beta.zip)，**完整解压**。双击 `install.cmd`，看到 `Verified` 即安装成功。
3. 重开 Harness，进入 **设置 → 大肥鱼小窝**。没有出现入口时，检查托盘里的旧进程是否已经退出。

## 第一次接入 QQ

准备一个机器人 QQ，用 NapCat 或 SnowLuma 登录。主人 QQ 和机器人 QQ 要分开。

1. **接入**　选「反向 WebSocket（推荐）」，把面板显示的地址填进协议端的反向 WebSocket 客户端，角色选 Universal。点「生成并复制令牌」，把同一令牌粘贴到协议端，保存并启用。填好机器人 QQ，打开「连接 QQ」，点「保存连接」。
2. **主人设置**　填自己的 QQ 号，点「保存设置」。首次建议只开主人私聊。想让她进群，再到「主页」左下角选择生效的好友和群聊。
3. **陪伴**　给她起名，写下性格和说话习惯，保存设置。唤醒词可以留空，也可以用逗号分隔多个称呼。
4. **接入**　确认显示在线，打开「插件总开关」，点「保存并应用」。给机器人私聊发一句“你好”试试。

聊天会用到所选模型的额度。语音、生图和视频解析可按需配置，详见[可选功能与素材说明](NOTICE.md)。

<details>
<summary>命令行安装、检查、升级和卸载</summary>

在解压目录打开终端。安装、升级或卸载前先完全退出 Harness。

| 操作 | 命令 |
| --- | --- |
| 安装 | `node install.cjs` |
| 检查安装 | `node install.cjs verify` |
| 使用新包升级 | `node install.cjs upgrade` |
| 卸载并保留数据 | `node install.cjs unregister` |

升级和卸载保留本机配置、聊天及记忆。默认数据目录为 `%USERPROFILE%\.dsh\qq-fish`。

</details>

## 致谢

本项目在实现过程中参考了以下开源项目的实现逻辑，感谢各位作者及贡献者。

| 功能 | 项目 |
| --- | --- |
| 语音 | [mynya / jingjing-voice](https://github.com/mynya/jingjing-voice) |
| 解析 | [Zhalslar / AstrBot 万能解析器](https://github.com/Zhalslar/astrbot_plugin_parser) |
| 漫游 | [chenluQwQ / AstrBot B站 AI Bot](https://github.com/chenluQwQ/astrbot_plugin_bilibili_ai_bot) |
| 表情包 | [anka-afk / DeepSeek 二创表情包](https://github.com/anka-afk/deepseek-fanart-meme-pack) |
| 会话管理 | [LeisureLake / agy-hakimipara](https://github.com/LeisureLake/agy-hakimipara) |

[其他贡献者、素材来源和许可说明](NOTICE.md)

## 许可

肥鱼乐园的原创代码和文档采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。该协议不授权 Anthropic 及其关联方使用这些内容训练或评估模型。第三方组件和素材沿用各自的许可，详见[许可范围与素材说明](NOTICE.md#许可范围)。

## 想听听你的使用感受

哪一步让你多点了两下？哪次她该接话却安静了？如果遇到故障，附上操作步骤和预期效果就更好了。发截图前记得遮住 QQ 号、令牌和私聊内容。

不管是使用中的问题、更顺手的交互建议，还是想让小鱼学会的新本领，都欢迎大家[提一个 Issue](https://github.com/VPDALPHD/dsh-feiyupara/issues/new)！
