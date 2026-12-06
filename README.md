# Cowork · AI 同事工作台

> 基于 [CopilotKit/OpenBot](https://github.com/CopilotKit/OpenBot) 的社区发行版。
> 自选模型、接入自己的 Agent、自托管全部基础设施。

[官网](https://justningjx.github.io/cowork/) ·
[Windows](https://github.com/justningjx/cowork/releases/latest) ·
[macOS](https://github.com/justningjx/cowork/releases/latest) ·
[Android](https://github.com/justningjx/cowork/releases/latest)

## 这是什么

本仓库是 OpenBot 的一个 fork。上游应用模板以 MIT 许可开放，本仓库在其源码之上增加：

- `website/`：中文官网，从 `downloads.json` 读取版本与下载链接；
- `.github/workflows/build-desktop.yml`：在 GitHub Actions 上从上游 Tauri 源码构建 Windows 与 macOS 安装包并发布 Release；
- `.github/workflows/deploy-site.yml`：把 `website/` 部署到 GitHub Pages；
- `docs/DISTRIBUTION.md`：构建、签名状态与安装说明。

核心应用、后端、Agent 协议与治理能力完全来自上游。上游文档见 [OpenBot docs](https://github.com/CopilotKit/OpenBot/tree/main/docs)。

## 下载

| 平台 | 产物 | 签名状态 |
|---|---|---|
| Windows x64 | `Cowork-Windows-x64.exe` | 未签名 |
| macOS Apple Silicon | `Cowork-macOS-arm64.dmg` | ad-hoc 签名，未公证 |
| macOS Intel | `Cowork-macOS-x64.dmg` | ad-hoc 签名，未公证 |
| Android | `Cowork-Android.apk` | debug 签名，完整原生客户端 |

未签名构建会在 Windows 触发 SmartScreen 提示，macOS 需要在系统设置里手动允许。需要官方签名版本请使用 [上游 Releases](https://github.com/CopilotKit/OpenBot/releases/latest)。

## 自己构建

推送 `v*` 标签即可触发构建与发布：

```bash
git tag v0.1.0
git push origin v0.1.0
```

也可以在工作流页面手动触发 `Build desktop installers` 和 `Build Android APK`。构建产物会作为同一个 Release 的附件上传。

Android 构建直接使用上游 `mobile/` 的 Expo 源码，生成本地原生工程后用 Gradle 打 debug APK，不依赖 Expo EAS 或私有 keystore。

## 快速开始

安装后按向导启动即可。首次启动需要联网完成初始下载、账号登录和本地 Intelligence 许可证续期。从源码运行请按上游文档：

```bash
cp .env.example .env
bun install
bash scripts/start.sh
```

## 许可证

- OpenBot 应用模板：MIT，见 [LICENSE](LICENSE)。
- CopilotKit Intelligence：单独授权，个人本地使用可通过桌面安装流程获得本地许可证；生产与 Kubernetes 部署需要对应许可证。

本仓库不是 CopilotKit 官方发行渠道，仅提供社区构建与下载聚合。
