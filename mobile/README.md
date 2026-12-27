# 校园同学圈 Android 客户端

此目录是同仓 Android 客户端，版本 2.6.25，Android versionCode 285。由 ligodan123-hhh 以根目录 MIT 许可发布。使用 Expo SDK 55、React Native 和 TypeScript。请保留父目录的共享 `lib/` 模块。徽章和认证帮助图片由 Web 端提供。

## 本地调试

1. 先按仓库根目录说明准备开发后端与测试数据。登录、发布和消息需要可用的 API，仅启动 Web 演示界面无法替代后端。
2. 准备 Node.js、npm、Android SDK、JDK 和 Android 模拟器。移动目录使用自己的 npm 锁文件。在仓库根目录执行以下命令。

```sh
cd mobile
npm ci
npm run typecheck
npm run android
```

`npm ci` 会用 `scripts/check-build-deps.mjs` 核验 SDK 55 的部分构建工具。首次原生构建会生成本地 Android 工程。开发时使用原生调试包，后续可用 `npm start` 启动 Metro。

模拟器默认连接宿主机的 `http://10.0.2.2:3000`，只用于本地调试。真机调试请先设置自己控制的 HTTPS 服务地址，再启动构建和 Metro。PowerShell 设置示例如下，保留域名只是示意，需替换后使用。

```powershell
$env:CAMPUS_API_ORIGIN = 'https://example.invalid'
npm run android
```

请使用纯站点地址，不带路径、账号或查询参数。切换到其他后端前请退出登录并清空本测试应用的数据，避免将之前的测试会话带到新环境。

## 可选能力

开箱配置禁用远程更新，移除了原应用的签名、所有者、远程项目和生产服务绑定。默认不注册远程推送。以下选项均通过构建环境提供。启用前先为自己的应用登记独立包名，并按需调整 `app.json` 和导航前缀。原生配置变化后需重新生成原生工程并编译，在此之前请保留自己的原生改动。

- Expo 和 FCM 使用 `CAMPUS_EXPO_PROJECT_ID` 和 `GOOGLE_SERVICES_JSON`。后者指向与应用包名匹配的本地 Android 客户端配置文件。服务端另行配置推送发送权限。
- 极光使用 `CAMPUS_JPUSH_APP_KEY` 指定本应用的 24 位公开 AppKey。在原生构建和调试服务中保持设置一致。未设置时禁用 Android 的 JCore 和 JPush 自动链接。
- `CAMPUS_VERIFICATION_HELP_URL` 为自选的 HTTPS 校验帮助页面。默认隐藏外链，请确认页面来源后再启用。

客户端构建配置可被读取。不可填写服务账号、推送主密钥、签名口令或用户凭证。请勿上传本地凭证或生成的安装包。分发前请核对 [第三方说明](THIRD_PARTY.md)，并独立复测原生构建、真机权限、推送、深链和应用升级。