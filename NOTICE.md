# 可选功能与素材说明

## 许可范围

[MITNC-1.0](LICENSE) 适用于肥鱼乐园可独立授权的原创代码和文档。第三方组件、改编内容和素材按各自的许可及使用条件处理。MITNC-1.0 的限制不适用于 [GNU AGPL v3](plugin/bilibot-LICENSE.txt) 覆盖的作品。

## 按需开启

- **语音**　在「语音工具」中下载引擎、声音包及一款模型，先试听，再在目标会话里开启。参考音来自 [萌音nya](https://space.bilibili.com/548945918) 的 [jingjing-voice](https://github.com/mynya/jingjing-voice)。语音由 [Breeze-TTS-2.cpp](https://github.com/HoppouAI/Breeze-TTS-2.cpp) 合成，发布包不含参考音、引擎或模型。请遵循 [Breeze TTS 2 使用条件](https://huggingface.co/BreezeBlue/Breeze-TTS-2)，仅用于研究与非商业用途，清楚标明合成语音。
- **生图**　在会话的生图面板选择服务并测试。1 号卡是 DeepSeek 角色三视图。使用内置自设时，识图会按需附带四人对照图，帮助区分角色。它不占图库编号，换用自己的自设后随之切换。生图服务会收到选中的参考图和画面描述。
- **视频**　用 Chrome 或 Edge 打开漫游页面，按提示安装需要的视频工具。扩展分享链接解析需要 Python 3.12、FFmpeg 和 FFprobe。在解压目录用 `python -m pip install -r plugin/lib/parser/requirements.txt` 安装依赖。可用环境变量 `FEIYU_PYTHON` 指定该环境的 python.exe。评论开关默认关闭，开启后可能使用所登录账号公开发言。
- **连接**　手动填写反向 WebSocket 地址和令牌即可。若需「读取 SnowLuma」，先把环境变量 `SNOWLUMA_CONFIG_DIR` 指向存放 onebot 配置文件的目录，重启 Harness。
- **数据**　聊天、记忆和配置存于本机的 `qq-fish` 目录。回复、预判、识图等功能会将必要的对话和附件交给相应模型处理。建议先只启用主人私聊。可在「陪伴」关闭工作工具或选择是否同步到工作区。

## 组件与致谢

- [AstrBot 万能解析器](https://github.com/Zhalslar/astrbot_plugin_parser) v1.6.1 的解析模块已适配到本插件，见 [MIT 许可](plugin/lib/parser/LICENSE)。
- [B站 AI Bot](https://github.com/chenluQwQ/astrbot_plugin_bilibili_ai_bot) v2.3.3 由 chenluQwQ、claude 创作。[评论提示词](plugin/lib/bili-prompts.js) 中的写作指南、回复目标和输出格式沿用该项目的内容，2027-01-01 适配到 Harness 的视频浏览与评论流程。见 [对应源码](https://github.com/VPDALPHD/dsh-feiyupara/tree/v1.0.0-beta/plugin/lib) 和 [GNU AGPL v3](plugin/bilibot-LICENSE.txt)。
- 会话设计参考 [agy-hakimipara](https://github.com/LeisureLake/agy-hakimipara)，视频取帧与图版阅读参考 [video-watch-plus](https://github.com/xinhailaopo/video-watch-plus/tree/8ca266f)。
- 笔记字体使用[汉仪新蒂下午茶体](https://www.sentyfont.com/sentytea.htm)。字体版权归原权利人所有。
- 内置表情沿用本项目维护的 155 张选集，感谢 [anka-afk 整理的 DeepSeek 二创表情包](https://github.com/anka-afk/deepseek-fanart-meme-pack) 及各位画师。图片、角色及商标权利归各自权利人。上游未逐张列出授权，本包不额外授予商用或再许可权。见[上游素材声明](plugin/assets/deepseek-fanart/CONTENT-NOTICE.txt)。署名补充或移除请求请[提交反馈](https://github.com/VPDALPHD/dsh-feiyupara/issues)。
- 随附组件的许可文件包括 [ws](plugin/ws-LICENSE.txt)、[Lucide](plugin/lucide-LICENSE.txt)、[zip.js](plugin/zip-js-LICENSE.txt) 和 [silk-wasm](plugin/lib/vendor/silk-wasm/LICENSE)。
