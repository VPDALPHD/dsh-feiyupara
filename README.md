<div align="center">

<img src="plugin/icon.png" width="94" alt="肥鱼乐园">

# 肥鱼乐园

**给 QQ 养一条会接梗、记得住往事，也会主动来找你的小鱼。**

V1.0.0（Beta） · Windows 版 DeepSeek Harness 插件 · 作者 **[VPDALPHD](https://github.com/VPDALPHD) 和 Astra**

[下载安装包](https://github.com/VPDALPHD/dsh-feiyupara/releases/download/v1.0.0-beta/dsh-feiyupara-1.0.0-beta.zip)　·　[反馈问题](https://github.com/VPDALPHD/dsh-feiyupara/issues)

</div>

## 和她一起生活

- **听得懂群聊的热闹。** 她会看上下文，判断大家在聊谁、什么时候适合接话。想让她活泼一点，或只在点名时回应，可以分群设置。
- **记得你随口提过的事。** 她会记笔记、学群里的黑话，睡觉时整理往事。记错了，点开头像就能帮她改。
- **口头禅也能教。** 不喜欢哪种说法，直接告诉她。课堂自带两张说话卡，帮她少说套话。
- **斗图、语音、自拍都能来。** 自带 155 张 DeepSeek 二创表情和一张生图人设卡。配好语音和生图后，听她开口，或请她画张合照。
- **还能陪你刷视频。** 发来分享链接一起聊，也可以让她逛逛 B 站和抖音，挑有意思的内容分享给你。

![肥鱼乐园的鱼塘首页](docs/pond.png)

## 安装

1. 在 Windows 上安装 [Node.js 24](https://nodejs.org/zh-cn/download) 和 DeepSeek Harness 桌面版（已在 `0.3.0-rc.4` 测试）。启动一次 Harness，配好能聊天的模型，再从系统托盘完全退出。
2. 下载 [dsh-feiyupara-1.0.0-beta.zip](https://github.com/VPDALPHD/dsh-feiyupara/releases/download/v1.0.0-beta/dsh-feiyupara-1.0.0-beta.zip)，**完整解压**。双击 `install.cmd`，看到 `Verified` 即安装成功。
3. 重开 Harness，进入 **设置 → 肥鱼乐园**。没有出现入口时，检查托盘里的旧进程是否已经退出。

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
