import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";
import { LEGAL_FRAMEWORK_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "数据请求与注销说明 - 校园同学圈" };
export default function DataRequestsInfoPage() {
  return <LegalDocument eyebrow="账号与个人信息" title="数据请求与注销说明" summary="登录用户可在“设置 → 账号与安全 → 我的数据与账号注销”统一发起导出或注销请求。" version={LEGAL_FRAMEWORK_VERSION} sections={[
    { title: "数据导出", paragraphs: ["导出采用 JSON 与 manifest，包含账号、资料、设置、内容、关系、圈子、校园协作记录、通知元数据，以及请求者参与会话中的合理消息范围。导出不会附带其他参与者的邮箱、私密资料或认证材料。", "导出文件仅允许当前账号下载，具有有效期；到期后服务端清除导出载荷，可重新申请。"] },
    { title: "账号注销", paragraphs: ["注销申请需要当前密码确认，并进入可配置冷静期。冷静期内允许登录和取消注销，但发布、评论、互动和私信等写操作会被限制。", "到期处理会删除私密资料、撤销身份并匿名化账号。为维持公共讨论连续性和安全治理，公开内容、会话中的必要记录及审计记录可能保留，但作者会显示为已注销用户。"] },
    { title: "暂缓与保留", paragraphs: ["存在未结案举报、账号安全调查、依法需要的保留或其他明确数据保全时，最终注销可被暂缓；请求状态会显示暂缓原因。最终期限和适用规则需由实际运营者在公开测试前确认。"] },
    { title: "认证材料", paragraphs: ["身份认证原始附件与普通资料分开存储，仅授权审核流程可读取。审核结束后由定时任务按既定保留窗口清理；正式保留期限将在隐私政策中以实际运营决定为准。"] },
  ]} />;
}
