import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";
import { LEGAL_FRAMEWORK_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "未成年人说明 - 校园同学圈" };
export default function MinorNoticePage() {
  return <LegalDocument eyebrow="安全与年龄保护" title="未成年人说明" summary="本社区主要服务高校校园生活，但不会仅凭学校场景推定每位用户均已成年。" version={LEGAL_FRAMEWORK_VERSION} sections={[
    { title: "谨慎使用", paragraphs: ["未满十八周岁的用户应在监护人指导下阅读相关协议并使用服务，不应公开宿舍房间、精确位置、联系方式或其他可能带来线下风险的信息。"] },
    { title: "线下与交易风险", paragraphs: ["涉及二手、互助、搭子或技能交流时，应优先选择校内公开区域，核验对方身份，不向陌生人提前转账，不接受平台外所谓客服或担保。"] },
    { title: "保护与反馈", paragraphs: ["发现诱导转账、骚扰、威胁、色情低俗或其他危害未成年人的内容，可立即拉黑并举报；紧急人身风险应及时联系监护人、学校相关部门或当地紧急服务。"] },
  ]} />;
}
