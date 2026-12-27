import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import path from "node:path";
import QRCode from "qrcode";
import {
  Bell,
  Camera,
  Compass,
  Download,
  Image as ImageIcon,
  Medal,
  MessageCircle,
  MoonStar,
  Newspaper,
  Rows3,
  ShieldCheck,
  Smartphone,
  Vibrate,
  Wifi,
  Apple,
  QrCode,
  type LucideIcon,
} from "lucide-react";

import { BrandLockup } from "@/components/brand-lockup";
import { IosNotifyForm } from "@/components/ios-notify-form";
import { formatMegabytes, readDownloadAsset } from "@/lib/download-metadata";
import {
  DOWNLOAD_APK_ROUTE_PATH,
  DOWNLOAD_APK_UNIVERSAL_FILENAME,
  DOWNLOAD_APK_UNIVERSAL_OBJECT_KEY,
  DOWNLOAD_APK_UNIVERSAL_ROUTE_PATH,
  readRemoteDownloadMetadata,
} from "@/lib/server/download-asset";
import { getSiteOrigin } from "@/lib/runtime-config";
import { buildSoftwareAppJsonLd } from "@/lib/structured-data";
import mobileManifest from "@/mobile/app.json";

export const metadata: Metadata = {
  title: "下载 App - 校园同学圈",
  description:
    "下载校园同学圈 Android 应用：发现同学、分享日常、互助成长。广东外语外贸大学校园生活社区。",
};

// 安装包元数据要反映发布后真实的 R2 对象（大小/更新日期/下载入口），
// 不能在构建时定格：构建机可能既没有 public/download 下的 APK，也没有最新对象。
export const dynamic = "force-dynamic";

const APK_PATH = "/download/gwtxq-app-latest.apk";
const APP_VERSION = mobileManifest.expo.version;
const DOWNLOAD_DIRECTORY = path.join(process.cwd(), "public", "download");

const FEATURES: Array<{
  icon: LucideIcon;
  title: string;
  description: string;
}> = [
  {
    icon: Newspaper,
    title: "校园动态",
    description: "瀑布流信息流，最新 / 推荐 / 关注三排版随心切换",
  },
  {
    icon: Rows3,
    title: "兴趣圈子",
    description: "闲置、搭子、互助、技能、失物、树洞六类功能圈",
  },
  {
    icon: MessageCircle,
    title: "即时消息",
    description: "私信沟通、系统通知与互动提醒，打开 App 即可查看",
  },
  {
    icon: Medal,
    title: "成长体系",
    description: "徽章、任务与身份名牌，记录你在校园里的每一步",
  },
  {
    icon: MoonStar,
    title: "深色模式",
    description: "浅色 / 深色 / 跟随系统，夜间浏览同样舒适",
  },
  {
    icon: ShieldCheck,
    title: "校园认证",
    description: "学生身份核验与隐私保护，社区真实可信",
  },
];

const PERMISSIONS: Array<{ icon: LucideIcon; label: string; usage: string }> = [
  { icon: Wifi, label: "网络", usage: "加载内容和收发消息" },
  { icon: ImageIcon, label: "存储 / 照片", usage: "上传图片、保存内容到本地" },
  { icon: Camera, label: "相机", usage: "拍摄照片用于聊天与发帖配图" },
  { icon: Bell, label: "通知", usage: "远程推送开放后接收消息提醒；当前请在 App 内查看" },
  { icon: Vibrate, label: "震动", usage: "新消息到达时的轻量触感反馈" },
];

const CHANGELOG = [
  "W6：校园动态信息流与三排版切换上线",
  "W7：闲置 / 搭子 / 互助等兴趣圈子开放",
  "W9：私信与应用内通知接通，远程推送待开放",
  "W10：徽章、任务与身份名牌成长体系",
  "W11：深色模式与多主题、校园认证",
  "W12：首页改版、性能优化与稳定性修复",
  "2.2：学信网认证、App 内改密/注销、圈子园主管理、收藏专辑、现代弹窗与全局 Toast",
  "2.3：修正 Android 自适应图标，完善个人页与资料展示",
  "2.3.1：修复消息导航与组织认证标记图标",
  "2.3.2：补齐大厅、我的与操作图标，并检查全部静态图标映射",
  "2.3.4：安装包缩小约四成，提供 x86 设备兼容下载",
  "2.3.5：徽章与学生认证标识和网站统一，完善匿名帖隐私保护",
  "2.3.6：完善圈子与协作任务、消息保存和历史读取，修复聊天滚动与相机权限",
  "2.3.7：登录与会话恢复更稳，修复评论幂等与圈子、消息页的显示问题",
  "2.3.8：注销前可选择保留或删除历史图片，已注销账号显示独立提示页；系统字号变化后文字不再被裁切",
  "2.3.9：安装包改由对象存储分发，下载与更新更稳定",
  "2.6.25：登录、注册、找回密码整体理顺——App 登录失败不再自动转注册（改为你自己点「我是新同学」）；找回密码新增「再输一次新密码」和两次不一致的提示；网页找回密码加了「1 验证邮箱 / 2 设置新密码」两步提示与显示密码开关。",
  "2.6.24：修复「已有账号的邮箱在登录页被带进注册流程」的问题——登录失败不再自动跳注册，注册入口改为由你自己点；注册时若邮箱已有账号会明确提示回登录或重置密码。",
  "2.6.23：修复头像和封面裁剪时的缩放变形，改为按比例等比缩放，拖动或滚轮缩放都不会把图片压扁。",
  "2.6.22：编辑资料时可以拖动裁剪头像和主页封面；注册时不再提前暴露邮箱是否被占用，提示改为可登录或找回密码的引导；性别、年龄移到资料最前面。",
  "2.6.21：App 的树洞内容改成与网页一致的深色信笺样式（黑卡 + 浅色文字），普通帖子保持原样。",
  "2.6.20：后台登录状态保持 30 天并在使用时自动续期；创始人可在「治理人员账号」直接建号、改角色、重置密码/MFA、退出所有设备，日常管理不再重复验证。",
  "2.6.19：运维告警不再发邮件，站点自检结果（就绪、备份、证书、磁盘、待审队列、5xx）直接显示在后台「系统状态」",
  "2.6.18：新增微信内置浏览器适配——顶部提示「在浏览器打开」，微信内不再展示分享与 APK 下载入口（改为复制链接与浏览器打开引导），降低微信内被拦截时的使用成本。",
      "2.6.17：修复原内容被彻底删除后，后台申诉详情打不开的问题——申诉、处置与审计记录仍能正常查看",
  "2.4.0：线下活动上线（发起、报名、候补、签到与提醒）；支持删除自己的评论、成长记录页与只读维护提示；双端功能与视觉对齐",
  "2.4.1：修复评论区作者资料缺失时的显示问题；下载页的版本号与校验值改为以安装包本身为准",
    "2.4.2：内容审核改为先发后审——发布不再等待审核，命中待复核规则的内容会进入后台队列由人工复查",
    "2.4.3：开启消息推送（点赞、评论、回复、私信提醒），可在设置里关闭",
    "2.4.4：下载改由对象存储直出，人多时下载更快、不占用站点带宽",
    "2.4.5：国内安卓机也能收到推送（不依赖 Google 服务），后台待审内容有积压时会自动提醒我处理",
    "2.4.6：App 里也能看到「平台官方 / 认证创作者 / 校园机构认证」标识；建圈前先告诉你还差什么，符合条件的同学可以直接在 App 里创建圈子",
    "2.4.7：修正「机构认证」入口跳错页面的问题；后台的邮件送达状态（送达 / 退信）现在能正确回写",
    "2.4.8：下载接口现在能正确回答「这个包在不在、多大」（下载管理器的探测不再报错）",
    "2.4.9：第一次来不用再找「注册」入口——在登录页填邮箱和密码点登录，没注册过的话会当场发验证码完成注册；网页和 App 都是这样",
    "2.5.0：个人主页不再重复显示同一个数字，「设置主徽章」改为只有在有徽章时才出现，等级从 Lv.1 起；纯图片帖不再留一块空白正文区",
    "2.5.1：安装包只带机型最通用的 arm64 版本，体积少了一半多；32 位老机型和模拟器仍可下载通用包。登录页也重做了：第一次来直接填邮箱和密码点「登录」就能注册，验证码可重发，失败时会明确告诉你原因",
    "2.5.2：修正下载页通用包大小多写了一个「约」的显示问题",
    "2.5.3：内容删除后，后台审核队列里指向它的旧案件会自动结案——运维告警不再被已经不存在的帖子「钉住」；证书检查遇到一次网络抖动也不会直接报警",
    "2.5.4：App 设置里加了「意见反馈」，遇到问题或想提建议可以直接发给我们",
    "2.5.5：App 首页也显示「精选」；官方账号的标识在 App 的信息流、帖子和评论里都能看到，网页端也更醒目；长文章开头不再重复显示同一段",
    "2.5.6：帖子详情页的作者名旁也显示「官方」标识，和首页、评论里保持一致",
    "2.5.7：去掉帖子详情顶部与作者重复的来源标签，标题不再被挤；首页「精选」里的那条内容不会在下面列表里再重复出现",
    "2.5.8：身份标识全站统一成同一套「平台官方 / 认证创作者 / 校园机构认证」；网页帖子详情改成和列表一致的白色卡片，不再突然换底色",
    "2.6.0：首页去掉置顶和「编辑精选」，只保留最新 / 推荐 / 关注三档；树洞从列表到详情全程匿名，不再出现昵称、头像和官方标识；详情页跟卡片同一套样式，点进去像把卡片展开；发布时有对应的功能提示，可以「不再提示」",
    "2.5.9：官方账号不再显示「未认证」，也能正常建圈和报名活动；点到不存在的帖子链接会提示「帖子不存在」而不是服务器出错；活动报名的提示文案改对了",
    "2.6.1：修复详情正文显示，评论删除与通知提示保持一致，支持删除自己发送的私信和群聊消息，优化详情打开过渡",
    "2.6.16：后台看用户更顺手——用户详情里直接列出他发布过的内容，点开右侧小窗就能看全文和图片；查看聊天记录去掉重复确认，选好用途一键打开并照常留审计；同时修好认证截图保留期的说明与自动清理",
    "2.6.15：修复链接里的 ID 不合法时整站报「服务暂时不可用」的问题——主页、帖子、会话、活动与后台案件现在统一提示「请求参数格式不正确」，不再计入服务故障；后台隐私取证与案件会话取证统一强制 MFA 验证",
    "2.6.3：修复树洞类型内容仍可能出现在他人公开主页的问题，统一公开内容与统计的隐私口径",
    "2.6.2：修复匿名内容在他人主页泄露、设置头像同步、建圈资格前置与固定提交按钮，完善后台申诉定位和审核上下文",
    "2.6.7：登录更持久——网页多设备同时在线互不踢、活跃用户会话滑动续期 90 天、后台从外链进入保持登录",
    "2.6.14：后台审核一键化——举报案件在列表和详情都能「一键通过」，未领取会自动领取并写入审计，处理完自动跳到下一条；支持本页批量通过；申诉可一键撤销/维持并自动带结论模板，详细处置仍可指定原因与期限",
    "2.6.13：修复 Android 15+ 全面屏下键盘盖住输入区——聊天/评论/发布/建圈输入栏随键盘顶起；网页移动浏览器键盘弹起时底部输入栏同步上移",
    "2.6.12：聊天与通知操作对标抖音——输入状态不再闪烁、上翻历史不误标已读、切会话保留草稿与失败消息、通知类推送直达通知 tab 并自动已读、已删评论通知可标读、当前会话不再重复弹横幅、通知分类未读角标、图片点按放大、连续消息合并、表情面板与键盘互斥",
    "2.6.11：聊天对标抖音——撤回不再限 2 分钟且可「重新编辑」、表情面板与收藏表情发送、纯表情大图展示、对方正在输入、单聊已读/未读、发送失败保留气泡点按重发、引用回复与复制、新消息进入动画",
    "2.6.10：所有上传的图片（发帖/评论/头像/圈头像/聊天）统一压缩存储——原图长边不超过 2048、约 1.5MB 以内，网页端上传前先压缩省流量，评论选图不再用原画质",
    "2.6.9：聊天不再弹 Invalid UUID 小错误；首页默认舒适流并与网页版卡片顺序/间距对齐；圈子列表/详情与网页版对齐（介绍页、相似圈子、置顶标识、可点成员、赞藏即时生效），加入/退出圈子修复",
    "2.6.8：聊天发图更快更省——发送前自动压缩、仅收静态照片（动图/超大图明确提示）、文字消息点击即上屏显示发送中",
    "2.6.6：修正通知开关开启态配色（夜间模式下开启/关闭一眼可辨），宣传前内容与文案核对",
    "2.6.5：修复无 Google 服务手机上推送开关无法保存的问题（极光通道单独可用即完成开启），推送提醒在国内安卓机真正可达",
    "2.6.4：首页「平台精选」恢复双端展示，后台推荐按最新设置生效；聊天支持归档与恢复，极光推送通知点击直达对应页面；未读数、登录失效清理与后台案件跳转更一致；触控与无障碍细节优化",
];

export default async function DownloadPage() {
  const origin = getSiteOrigin();
  // 优先用 R2 上的正式对象：release 目录里残留的安装包只是构建/测试遗留物，
  // 一旦它抢先命中，页面就会展示一个和线上候选包不一致的旧版本与旧 SHA-256。
  // 只有 R2 未配置或对象不存在时，才回落到本地文件（本机开发、离线预览）。
  const remoteApk = await readRemoteDownloadMetadata();
  const latestApk = remoteApk.exists
    ? remoteApk
    : await readDownloadAsset(DOWNLOAD_DIRECTORY, "gwtxq-app-latest.apk", { hash: true });
  const apkPath = remoteApk.exists ? DOWNLOAD_APK_ROUTE_PATH : APK_PATH;
  const apkUrl = `${origin}${apkPath}`;
  // 主包只带 arm64-v8a；32 位老机型与 x86 模拟器另给通用包（体积大约是主包的两倍）。
  const remoteUniversal = await readRemoteDownloadMetadata(
    DOWNLOAD_APK_UNIVERSAL_OBJECT_KEY,
    DOWNLOAD_APK_UNIVERSAL_FILENAME,
  );
  const universalUrl = remoteUniversal.exists ? `${origin}${DOWNLOAD_APK_UNIVERSAL_ROUTE_PATH}` : null;
  // 版本号优先用安装包自身读到的值：换包期间站点构建版本可能落后于 R2 对象，
  // 展示给用户的必须是他真正下载到的那个版本。
  const servedVersion = latestApk.version ?? APP_VERSION;
  // 安装包本身已包含 arm64-v8a / armeabi-v7a / x86 / x86_64 四种原生库（同一份 APK，
  // 由 Android 安装时按 ABI 取用），所以不再单独发「通用兼容包」——旧的那份静态文件
  // 是 2.3.x 遗留产物，挂在页面上只会让人下到旧版本。
  const sizeLabel = formatMegabytes(latestApk.bytes);
  const qrDataUrl = await QRCode.toDataURL(apkUrl, {
    margin: 1,
    width: 360,
    errorCorrectionLevel: "M",
    color: { dark: "#121416", light: "#ffffff" },
  });
  const appJsonLd = buildSoftwareAppJsonLd({
    name: "校园同学圈",
    version: servedVersion,
    description:
      "广东外语外贸大学校园生活社区——发现同学、分享日常、互助成长。Android 预览版。",
    url: apkUrl,
    fileSize:
      latestApk.bytes && latestApk.bytes > 0
        ? `${(latestApk.bytes / (1024 * 1024)).toFixed(1)}MB`
        : undefined,
    operatingSystem: "Android 9.0+",
  });

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd) }}
      />
      {/* 顶部迷你导航：公开页自带轻量 chrome */}
      <div className="border-b border-border/60">
        <div className="mx-auto flex h-14 w-full max-w-[760px] items-center justify-between px-4 sm:px-6">
          <BrandLockup compact priority />
          <Link
            href="/"
            className="tap-feedback rounded-full border border-border/60 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            返回首页
          </Link>
        </div>
      </div>

      {/* 1. Hero 区 */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-primary/12 via-primary/6 to-transparent" />
        <div className="relative mx-auto flex w-full max-w-[760px] flex-col items-center px-4 pb-10 pt-12 text-center sm:px-6">
          <div className="relative size-24 overflow-hidden rounded-[26px] shadow-[0_18px_44px_-20px_rgba(31,163,141,0.55)] ring-1 ring-primary/20">
            <Image
              src="/brand/gwtxq-icon-512.png"
              alt="校园同学圈 App 图标"
              width={96}
              height={96}
              priority
              className="size-full object-cover"
            />
          </div>
          <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">
            下载校园同学圈 App
          </h1>
          <p className="mt-3 max-w-[46ch] text-sm leading-7 text-muted-foreground sm:text-base">
            广东外语外贸大学校园生活社区——发现同学、分享日常、互助成长。
          </p>
          <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            <Smartphone className="size-3.5" />
            Android 预览版 · v{servedVersion}
          </p>
        </div>
      </section>

      {/* 2. 功能亮点 */}
      <section className="mx-auto w-full max-w-[760px] px-4 sm:px-6">
        <h2 className="text-lg font-bold">你将在 App 里获得</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="flex items-start gap-3.5 rounded-[18px] border border-border/60 bg-card p-4"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="mt-1 block text-[13px] leading-6 text-muted-foreground">
                  {description}
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Android 下载区（核心） */}
      <section className="mx-auto w-full max-w-[760px] px-4 pt-12 sm:px-6">
        <div className="overflow-hidden rounded-[24px] border border-primary/20 bg-card shadow-[0_24px_60px_-36px_rgba(31,163,141,0.45)]">
          <div className="grid gap-6 bg-gradient-to-br from-primary/14 via-card to-card p-6 sm:grid-cols-[auto_1fr] sm:items-center sm:p-8">
            {/* 二维码 */}
            <div className="mx-auto flex flex-col items-center" data-wechat-hide>
              <div className="rounded-[20px] bg-white p-3 shadow-sm ring-1 ring-black/5">
                {/* eslint-disable-next-line @next/next/no-img-element -- 服务端生成的 data URI 二维码 */}
                <img
                  src={qrDataUrl}
                  alt="下载 Android APK 的二维码"
                  width={200}
                  height={200}
                  className="size-[200px] rounded-[10px]"
                />
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <QrCode className="size-3.5" />
                扫码下载 Android APK
              </p>
            </div>

            <div className="min-w-0">
              <h2 className="text-xl font-bold">Android 下载</h2>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">版本</dt>
                <dd>v{servedVersion}（预览版）</dd>
                <dt className="text-muted-foreground">大小</dt>
                <dd>{sizeLabel ?? "以实际下载文件为准"}</dd>
                <dt className="text-muted-foreground">更新</dt>
                <dd>{latestApk.updatedAt ?? "以实际下载文件为准"}</dd>
                <dt className="text-muted-foreground">系统</dt>
                <dd>Android 9.0 及以上</dd>
              </dl>
              <div
                data-wechat-only
                className="mt-5 rounded-[14px] border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900"
              >
                微信内置浏览器无法直接下载安装包：请点右上角 ··· → <b>在浏览器打开</b> 本页，再点下面的下载按钮。
              </div>
              <a
                href={apkPath}
                download={`gwtxq-app-${servedVersion}-preview.apk`}
                data-wechat-hide
                className="tap-feedback mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-[0.99] sm:w-auto sm:min-w-[240px]"
              >
                <Download className="size-5" />
                下载 Android APK
              </a>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                当前为预览版，正式版将上架应用商店。手机浏览器打开本页可直接下载安装。
              </p>
              {latestApk.sha256 ? (
                <p className="mt-2 break-all rounded-[10px] bg-secondary/60 px-3 py-2 font-mono text-[11px] leading-5 text-muted-foreground">
                  SHA-256：{latestApk.sha256}
                </p>
              ) : null}
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                主包只带 arm64 原生库（近几年的安卓机都是 arm64），体积约为通用包的一半。装不上时再点下面这一行。
              </p>
              {universalUrl ? (
                <a
                  href={DOWNLOAD_APK_UNIVERSAL_ROUTE_PATH}
                  download={`gwtxq-app-${servedVersion}-universal.apk`}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  32 位老机型 / x86 模拟器：下载通用包
                  {remoteUniversal.bytes ? `（${formatMegabytes(remoteUniversal.bytes)}）` : ""}
                </a>
              ) : null}
            </div>
          </div>

          {/* 更新日志 */}
          <div className="border-t border-border/60 px-6 py-5 sm:px-8">
            <h3 className="text-sm font-bold">近期更新</h3>
            <ul className="mt-2 grid gap-1.5">
              {CHANGELOG.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-[13px] leading-6 text-muted-foreground"
                >
                  <Compass className="mt-1.5 size-3.5 shrink-0 text-primary" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* 所需权限 */}
          <div className="border-t border-border/60 px-6 py-5 sm:px-8">
            <h3 className="text-sm font-bold">所需权限说明</h3>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {PERMISSIONS.map(({ icon: Icon, label, usage }) => (
                <li
                  key={label}
                  className="flex items-center gap-2.5 rounded-[12px] border border-border/50 bg-secondary/40 px-3 py-2.5"
                >
                  <Icon className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{label}</span>
                    <span className="block text-xs leading-5 text-muted-foreground">
                      {usage}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-start gap-2 rounded-[12px] bg-primary/8 px-3.5 py-3 text-xs leading-6 text-primary">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              APK 经过安全检测，来源可信。安装时如提示「未知来源」，请在系统设置中允许安装此应用。
            </p>
          </div>
        </div>
      </section>

      {/* 4. iOS 区 */}
      <section className="mx-auto w-full max-w-[760px] px-4 pt-10 sm:px-6">
        <div className="rounded-[24px] border border-border/60 bg-card p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-[14px] bg-secondary text-secondary-foreground">
              <Apple className="size-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold">iOS 版</h2>
              <p className="text-sm text-muted-foreground">
                iOS 版暂未上线 App Store，TestFlight 内测即将开放。
              </p>
            </div>
          </div>
          <div className="mt-5">
            <p className="mb-2 text-sm font-medium">上线后第一时间通知我</p>
            <IosNotifyForm />
          </div>
        </div>
      </section>

      {/* 5. 扫码引导 */}
      <section className="mx-auto w-full max-w-[760px] px-4 pt-10 sm:px-6">
        <div className="rounded-[20px] border border-dashed border-primary/30 bg-primary/6 px-5 py-5 text-center">
          <p className="flex items-center justify-center gap-2 text-sm font-medium text-primary">
            <QrCode className="size-4" />
            手机扫码或在手机浏览器打开本页下载
          </p>
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
            桌面端建议用手机相机 / 微信「扫一扫」上方二维码；移动端访问时直接点击「下载 Android APK」即可。
          </p>
        </div>
      </section>

      {/* 6. 页脚 */}
      <footer className="mx-auto w-full max-w-[760px] px-4 pb-12 pt-12 sm:px-6">
        <div className="border-t border-border/60 pt-6">
          <BrandLockup className="mb-4" />
          <nav
            aria-label="站点导航"
            className="flex flex-wrap gap-x-5 gap-y-2 text-sm"
          >
            <Link href="/download" className="font-medium text-primary">
              下载 App
            </Link>
            <Link href="/login" className="text-muted-foreground hover:text-foreground">
              登录 / 注册
            </Link>
            <Link href="/privacy" className="text-muted-foreground hover:text-foreground">
              隐私政策
            </Link>
            <Link href="/terms" className="text-muted-foreground hover:text-foreground">
              用户协议
            </Link>
            <Link
              href="/community-guidelines"
              className="text-muted-foreground hover:text-foreground"
            >
              社区规范
            </Link>
          </nav>
          <p className="mt-5 text-xs leading-5 text-muted-foreground">
            校园同学圈 · 面向广东外语外贸大学同学的非官方校园社区。Android 预览版仅供体验测试。
          </p>
        </div>
      </footer>
    </main>
  );
}
