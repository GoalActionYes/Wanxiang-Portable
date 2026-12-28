# 万象藏馆 4.2

## 4.2.0 探索首页与三馆浏览

从 4.0 便携版升级时，退出程序，将 [v4.2.0 源码包](https://github.com/GoalActionYes/Wanxiang-Portable/archive/refs/tags/v4.2.0.zip) 内的 `resources` 合并到便携版同名目录。保留原运行环境。带有定制后台服务的版本请使用对应版本的更新。

- 探索首页优先推荐，点击「换一批」轮换漫画、图片和视频。可继续阅读、续看图集和视频。输入作品名并回车置顶，再次输入可取消。作品入口按图库已有文字与标签检索。
- 图库默认将二级及更深目录中直接包含的 3 至 500 张图片折叠为一套，可手动切换为单图。按人物、标签等筛选时展开匹配图片。
- 影厅悬停约半秒后静音预览，优先复用最近的本地预览。正式播放单独记忆进度。已配置视频和图库路径时，可通过「迁移预览」重新盘点来补充图库目录中的视频。已加入保护的项目不参与补充。
- 漫画馆默认按系列展示，优先选择最近读到的分卷。可逐卷浏览或按作者、社团查找。

## 4.1.0 迁移预览

在侧栏打开「迁移预览」。点击「添加只读项目」选择需要保护的项目文件夹，再点击「重新盘点」。可按类型、处理建议、路径或馆内编号筛选。盘点只读访问素材，快照保存在当前藏馆的本机数据目录。漫画按目录内的文件计数，包含附件。取消扫描或遇到读盘错误时保留上一份完整快照。

预览不执行归档。已添加的只读目录受应用内回收站操作保护。「疑似项目」仅是提示，请将需要保护的目录加入只读列表。此版本对未变文件保留编号，尚未支持自行在资源管理器中移动文件后自动恢复关联。

本地漫画、图片和视频管理工具，适用于 Windows 10/11 x64。无需安装 Billfish 或另装 Node.js。使用时不需要登录。

[下载 Windows 免安装版](https://github.com/GoalActionYes/Wanxiang-Portable/releases/latest/download/Wanxiang-4.0.0-win-x64.zip) · [发行记录与校验值](https://github.com/GoalActionYes/Wanxiang-Portable/releases)

## 第一次使用

1. 在 Releases 下载 **Wanxiang-4.0.0-win-x64.zip**。完整解压到可写的本地文件夹，运行 **万象藏馆.exe**。GitHub 自动生成的 Source code 压缩包不含运行环境。
2. 取一个藏馆名称，选择漫画、图片、视频目录中的至少一种。漫画建议一书一夹，支持图片文件夹、ZIP、CBZ 和 PDF。视频优先使用 MP4 或 WebM，内置播放器无法解码时可用系统播放器。
3. 单击「创建并打开」。打开万象图库后，首次索引大图库需要一点时间。新增素材后可点书架刷新、图库同步或刷新视频。
4. 在窗口顶部「藏馆」菜单中切换或新建资料库。每个藏馆可分别设置三个目录。换盘或改变目录时请新建藏馆，旧馆记录不会自动合并。

## 常用功能

- 书架提供历史续读、随机选书和相似推荐。阅读时按 R 换一本未读漫画。
- 在图库搜索栏旁点「＋」新建标签。用图钉置顶、拖动左侧手柄排序。点「整理」可多选图片、批量打标签或移除标签。
- 新建藏馆默认关闭空闲分析。在「藏馆」菜单开启后，程序运行期间、接通电源且系统空闲至少 3 分钟时才会分批分析，使用电脑后在处理间隙暂停。只用本机 CPU，分析进度保存在本机。相似图片与描述检索的覆盖率取决于已分析的素材。
- **注意删除操作**。导入和扫描不会移动原件。阅读漫画时按 Delete 会直接把当前可删除的图片页送到 Windows 回收站，图库删除也会在确认后移动原图。不要在仅有一份的重要素材上试用删除功能。

## 数据和更新

默认数据目录为 `%LOCALAPPDATA%\Wanxiang4`。通过「藏馆 → 打开数据目录」查看当前资料库。先退出软件再备份整个配置与资料库。更换版本时解压到新的程序目录，不要覆盖个人数据。便携指程序免安装，不代表个人资料自动随 U 盘迁移。不要分享个人数据库、缓存或配置文件。

## 开发与第三方组件

仓库提供应用源码，运行环境和本地模型随 Release 分发。使用发行版作为运行底座，退出应用后将仓库中的 resources/app 和 resources/wanxiang 覆盖到解压目录中的对应位置即可测试修改。保留运行库和模型。主进程入口为 resources/app/main.cjs，资料库索引与阅读模块位于 resources/wanxiang。模型、压缩格式和 Windows 系统解码组件有各自的支持范围。

本项目延续 OpenComic 改造版的阅读工作流，4.0 使用独立的 Electron 启动入口。保留上游 GNU GPL v3 许可文件和组件声明。运行环境包括 Electron 45.6.1、Node.js 24.22.3、sharp、libvips、7zip-native 和 7-Zip 26.06。图像语义功能使用 MobileCLIP 和 ONNX Runtime。第三方组件遵循各自的许可，详见发行文件内的通知与许可文本。

- [OpenComic](https://github.com/ollm/OpenComic)
- [Electron](https://github.com/electron/electron) 和 [Node.js](https://github.com/nodejs/node)
- [sharp](https://github.com/lovell/sharp) 和 [libvips](https://github.com/libvips/libvips)
- [7-Zip 源码](https://github.com/ip7z/7zip/tree/26.06) 与 [7zip-native](https://www.npmjs.com/package/7zip-native)
- [MobileCLIP 模型来源](https://huggingface.co/Xenova/mobileclip_s0/tree/757d59c9c6870a76a4b0306f05f5061bca15c39f) 与 [ONNX Runtime](https://github.com/microsoft/onnxruntime)

此为未签名的社区版本。公开发行包只含空白目录模板，不含示例藏书或个人记录。
