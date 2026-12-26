# ProtoFlow Studio

在本机把需求做成可以点击的全景交互原型。先比较三种设计风格，再逐页设计、调整组件，最后导出一份可以在浏览器里打开的 HTML。

**[下载 Mac 通用版](https://github.com/pengcong2020520/protoflow-studio-releases/releases/latest/download/ProtoFlow-Studio.dmg)**　·　**[下载 Windows x64 版](https://github.com/pengcong2020520/protoflow-studio-releases/releases/latest/download/ProtoFlow-Studio-Setup.exe)**

无需登录 GitHub。也可以查看[历史版本](https://github.com/pengcong2020520/protoflow-studio-releases/releases)或[下载最新版 SHA-256 校验文件](https://github.com/pengcong2020520/protoflow-studio-releases/releases/latest/download/SHA256SUMS.txt)。

![ProtoFlow Studio 首页，打开习惯打卡示例或输入自己的设计需求](images/desktop.png)

## 安装并体验

1. **安装**　Mac 支持 Apple 芯片和 Intel 处理器，打开 DMG 后将 ProtoFlow Studio 拖到「应用程序」。Windows x64 用户运行 EXE 并按照提示完成安装。
2. **试用**　打开「日常 · 习惯打卡」示例，查看页面之间的跳转。浏览已有设计无需连接模型。
3. **新建设计**　点右上角「连接」，选择本机已登录、支持看图的 CLI，或填写兼容的 API 配置。输入设计需求，点「生成 3 版」，等待三种方案出现。

截图和交互检查需要 Chrome、Edge 或 Chromium。项目自动保存在本机。生成或检查时，所选模型服务会收到完成任务所需的需求和截图。

当前 Mac 版使用临时签名，未经 Apple 公证。Windows 版未签名，系统可能提示发布者未验证。请核对来源和校验值后再安装。

## 核对下载文件

把安装包和同一版本的 `SHA256SUMS.txt` 放到同一目录。Mac 在终端运行 `shasum -a 256 ProtoFlow-Studio.dmg`，Windows 在 PowerShell 运行 `Get-FileHash .\ProtoFlow-Studio-Setup.exe -Algorithm SHA256`。输出应与校验文件中对应的摘要一致。
