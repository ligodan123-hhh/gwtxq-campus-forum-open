import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ExternalLink, LockKeyhole, ShieldCheck } from "lucide-react";

import { BrandLockup } from "@/components/brand-lockup";
import { Button } from "@/components/ui/button";

const steps = [
  {
    title: "找到学信网官方入口",
    detail: "可以在微信或浏览器搜索“学信网”，认准学信网官方服务与 chsi.com.cn 域名。不要把账号密码交给任何人。",
    image: "/help/student-verification/step-01.webp",
    width: 1200,
    height: 840,
    alt: "在搜索结果中认准学信网官方服务",
  },
  {
    title: "进入学信档案",
    detail: "打开学信网服务菜单，选择“学信档案”，随后按学信网提示由本人登录。",
    image: "/help/student-verification/step-02.webp",
    width: 1200,
    height: 2521,
    alt: "学信网服务菜单中的学信档案入口",
  },
  {
    title: "打开在线验证报告",
    detail: "进入学信档案后，在首页功能区选择“在线验证报告”。",
    image: "/help/student-verification/step-03.webp",
    width: 1200,
    height: 2555,
    alt: "学信档案首页的在线验证报告入口",
  },
  {
    title: "进入你的学信档案",
    detail: "如果页面先显示介绍页，点击“进入学信档案”继续。",
    image: "/help/student-verification/step-04.webp",
    width: 1200,
    height: 2559,
    alt: "学信档案介绍页的进入学信档案按钮",
  },
  {
    title: "查看教育部学籍在线验证报告",
    detail: "在在线验证报告列表中找到《教育部学籍在线验证报告》，点击对应的“查看”。不要选择学历或学位报告。",
    image: "/help/student-verification/step-05.webp",
    width: 1200,
    height: 1150,
    alt: "教育部学籍在线验证报告及查看按钮",
  },
  {
    title: "确认有效期并复制 16 位在线验证码",
    detail: "先确认报告状态为“有效”；如已失效，请在学信网延长验证有效期。打开报告后复制其中的 16 位在线验证码。",
    image: "/help/student-verification/step-06.webp",
    width: 653,
    height: 372,
    alt: "报告有效状态和延长验证有效期入口，不包含在线验证码",
  },
  {
    title: "返回校园同学圈完成认证",
    detail: "把 16 位在线验证码粘贴到在校生认证页并提交。平台只使用该验证码进行人工核验，不需要报告文件。",
  },
] as const;

export function StudentVerificationHelp({ backHref = "/register" }: { backHref?: string }) {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[640px] px-4 pb-24 pt-3">
      <header className="flex min-h-14 items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="rounded-[12px]">
          <Link href={backHref} aria-label="返回上一页"><ArrowLeft className="size-5" /></Link>
        </Button>
        <div>
          <h1 className="text-lg font-semibold">如何获取学信网在线验证码？</h1>
          <p className="text-xs text-muted-foreground">仅在学信网官方页面操作，全程不向平台提供账号密码</p>
        </div>
      </header>

      <BrandLockup className="mt-2 rounded-[16px] border border-border/55 bg-card px-3 py-2" />

      <section className="mt-3 rounded-[18px] border border-primary/20 bg-primary/5 p-4">
        <div className="flex gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="text-sm leading-6">
            <p className="font-semibold">认准 chsi.com.cn</p>
            <p className="text-muted-foreground">校园同学圈不会要求你提供学信网账号、密码、身份证、学号、报告 PDF、二维码或自拍。</p>
          </div>
        </div>
      </section>

      <ol className="mt-5 grid gap-4">
        {steps.map((step, index) => (
          <li key={step.title} className="overflow-hidden rounded-[18px] border border-border/65 bg-card">
            <div className="flex gap-3 p-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{index + 1}</span>
              <div>
                <h2 className="font-semibold">{step.title}</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.detail}</p>
              </div>
            </div>
            {"image" in step ? (
              <div className="border-t border-border/55 bg-white p-2">
                <Image src={step.image} width={step.width} height={step.height} sizes="(max-width: 640px) calc(100vw - 48px), 608px" alt={step.alt} loading={index === 0 ? "eager" : "lazy"} className="mx-auto h-auto max-h-[520px] w-full object-contain" />
              </div>
            ) : null}
          </li>
        ))}
      </ol>

      <Button asChild variant="outline" className="mt-4 min-h-11 w-full rounded-[13px]">
        <a href="https://www.chsi.com.cn/xlcx/bg.do" target="_blank" rel="noreferrer">前往学信网官方服务<ExternalLink className="size-4" /></a>
      </Button>

      <section id="privacy" className="mt-8 scroll-mt-6 rounded-[18px] border border-border/65 bg-card p-5">
        <div className="flex items-center gap-2"><LockKeyhole className="size-5 text-primary" /><h2 className="font-bold">认证与隐私说明</h2></div>
        <div className="mt-3 grid gap-3 text-sm leading-6 text-muted-foreground">
          <p><strong className="text-foreground">为什么认证：</strong>帮助同学区分“已验证登录邮箱”和“已核验在校身份”，降低冒充学生带来的风险；认证不代表平台为交易或线下见面担保。</p>
          <p><strong className="text-foreground">需要提供：</strong>一枚仍在有效期内的 16 位在线验证码。审核员会在学信网官方页面核对学校与当前在校状态。</p>
          <p><strong className="text-foreground">谁能看到：</strong>只有具备身份审核权限的工作人员可显式查看临时验证码；每次查看都会记录审计。其他用户只能看到认证结果和认证类型。</p>
          <p><strong className="text-foreground">保存多久：</strong>验证码使用应用层加密临时保存；审核通过、拒绝或要求重新提交后立即清理密文，未处理凭证最长保留 14 天。上传的认证截图会在审核结束后保留 30 天用于复核与申诉，到期自动删除。平台继续保留申请结果、处理时间、理由和必要审计记录。</p>
          <p><strong className="text-foreground">如何删除：</strong>你可以在“数据请求说明”中申请访问或删除相关个人信息；账号注销流程也会处理与账号关联的数据，依法或为安全审计必须保留的最小记录除外。</p>
          <p><strong className="text-foreground">标识有何不同：</strong>邮箱验证只证明邮箱可用；校园认证证明经核验的身份属性；成长徽章记录社区行为；圈主等角色只表示特定圈子的管理权限；会员标识仅代表当前会员方案，五者互不替代。</p>
        </div>
        <Button asChild variant="link" className="mt-3 h-auto px-0"><Link href="/data-requests">查看数据请求说明</Link></Button>
      </section>
    </main>
  );
}
