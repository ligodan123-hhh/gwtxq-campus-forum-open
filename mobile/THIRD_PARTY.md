# Android 第三方说明

本仓的 MIT 许可适用于本项目原创代码。外部依赖、图标和原生 SDK 的授权由各自作者提供。源码包保留依赖清单与构建校验信息，不包含安装后的依赖树、第三方补丁测试夹具、应用商店签名或原生二进制。

## 依赖核对

本目录的 `package.json` 声明直接依赖，`package-lock.json` 固定 npm 包版本、来源、完整性和许可元数据。以下说明供复核，不能替代随软件分发的完整许可文本。

- Expo SDK、React、React Native、React Navigation、TanStack Query 等负责运行、导航及数据加载。
- 图标通过 Lucide React Native 组件渲染。发行时请保留 Lucide 与所含 Feather 图标的相应许可和作者声明。如使用 Expo 向量图标或字体，需按实际使用的图标集另行核对。
- npm 依赖中有 MIT、ISC、BSD、Apache-2.0、MPL-2.0 等多种声明。浏览器兼容数据 `caniuse-lite` 的锁文件标记为 CC-BY-4.0。若分发该数据，请保留其来源、署名、变更说明和许可信息。
- 极光的 JCore 与 JPush React Native 桥接依赖和其原生 SDK 是不同分发物。启用推送前，请分别复核极光、Firebase、Expo 推送的服务要求、数据使用说明及所需用户同意。

发布 APK 或 AAB 时，按实际打包结果核对 JS、字体、图片、Gradle 及原生传递依赖。保留许可、版权和 NOTICE 文件，并处理适用的源码提供要求。npm 锁文件不覆盖全部 Android 原生依赖。