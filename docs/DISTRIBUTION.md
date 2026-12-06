# 构建与分发说明

## 产物

| 平台 | runner | Tauri bundle | Release 文件名 |
|---|---|---|---|
| Windows x64 | `windows-latest` | `nsis` | `Cowork-Windows-x64.exe` |
| macOS arm64 | `macos-15` | `dmg` | `Cowork-macOS-arm64.dmg` |
| macOS x64 | `macos-15-intel` | `dmg` | `Cowork-macOS-x64.dmg` |
| Android | `ubuntu-latest` | Expo prebuild + Gradle `assembleDebug` | `Cowork-Android.apk` |

Android 产物来自上游 `mobile/` 的完整 Expo/React Native 客户端，不是网页壳。包含会话、Bot 管理、审批、规则、记忆、Routines 等界面。默认服务器为 `https://api.open.bot`，可在 App 内添加自托管服务器。

## 构建流程

`.github/workflows/build-desktop.yml` 在推送 `v*` 标签或手动触发时运行：

1. 检出代码；
2. 安装 Bun 1.4.3 与 Rust stable；
3. 在 `desktop/` 执行 `bun install --frozen-lockfile`；
4. 执行 `bun scripts/desktop-version.ts internal` 生成构建版本信息；
5. Windows 上预取 Tauri 的 NSIS 工具；
6. 在 `desktop/` 执行 `bun run tauri build --config src-tauri/tauri.build-version.conf.json -- --locked`；
7. 把安装包上传为 artifact，并附加到同一个 Release。

`.github/workflows/build-android.yml` 在同样的触发条件下构建 Android：

1. 安装 Node 22 与 JDK 17；
2. 在 `mobile/` 执行 `npm ci`；
3. `npx expo prebuild --platform android --clean` 生成本地原生工程（不依赖 EAS）；
4. `./gradlew assembleDebug` 产出 `app-debug.apk`；
5. 重命名为 `Cowork-Android.apk` 并上传到同一个 Release。

构建未设置 `OPENBOT_BUNDLED_CLI`、`OPENBOT_ONEPASSWORD_HELPER` 与 `OPENBOT_PINNED_DEPLOYMENT`，因此不会打包 CLI、1Password helper，也不会把某个部署清单编译进二进制。这是有意选择：不需要 Docker、Go 与私有签名材料，构建链更容易在 fork 上跑通。代价是安装包内的本地部署跟随最新公开部署，而不是固定到某个 commit。

## 签名状态

- Windows：未签名。首次运行会触发 SmartScreen，需要选择「更多信息 → 仍要运行」。
- macOS：ad-hoc 签名，未公证。下载后可能被 Gatekeeper 拦截，可在「系统设置 → 隐私与安全性」中允许，或执行：

  ```bash
  sudo xattr -rd com.apple.quarantine /Applications/OpenBot.app
  ```
- Android：debug keystore 签名。安装时系统可能提示「未知来源」，需手动允许。它不能上架 Google Play，也不使用 Play 上传密钥。

需要正式签名与公证请配置 Apple Developer 证书、Windows Authenticode 证书并修改工作流；或直接使用上游签名安装包。

## 更新官网下载链接

官网读取 `website/downloads.json`。新版本发布后更新 `version` 与各条目的 `url`，然后推送到 `main`；`deploy-site.yml` 会重新部署 GitHub Pages。

`releases/latest/download/<asset>` 会始终指向最新 Release，因此只要 Release 附件文件名保持不变，官网无需改 URL。

## 许可证提醒

OpenBot 应用模板为 MIT；CopilotKit Intelligence 单独授权。分发未签名社区构建时，请在官网与 README 中保留来源与许可证说明。
