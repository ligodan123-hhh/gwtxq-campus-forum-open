export type MarketGood = {
  id: string;
  title: string;
  price: string;
  originalPrice: string;
  condition: string;
  category: string;
  location: string;
  sellerId: string;
  sellerName: string;
  sellerInitials: string;
  listedAt: string;
  createdAt?: string;
  expiresAt?: string;
  status?: "active" | "已售出" | "已关闭" | "已过期" | "已下架";
  tags: string[];
  coverTone: "mint" | "blue" | "gold" | "coral" | "slate";
  description: string;
  safetyTip: string;
};

export type ErrandTask = {
  id: string;
  title: string;
  type: string;
  reward: string;
  deadline: string;
  from: string;
  to: string;
  urgency: "普通" | "较急" | "很急";
  status: "待接单" | "进行中" | "已完成" | "已取消" | "已过期";
  publisherId?: string;
  createdAt?: string;
  expiresAt?: string;
  publisher: string;
  description: string;
  safetyTip: string;
};

export type SkillService = {
  id: string;
  title: string;
  type: string;
  price: string;
  providerId: string;
  providerName: string;
  providerInitials: string;
  providerAvatarMediaId?: string | null;
  profileHref?: string;
  rating: string;
  praiseCount: number;
  availableTime: string;
  tags: string[];
  intro: string;
  note: string;
};

export type BuddyMatch = {
  id: string;
  title: string;
  type: string;
  time: string;
  location: string;
  currentPeople: number;
  targetPeople: number;
  createdAt?: string;
  expiresAt?: string;
  status?: "active" | "已关闭" | "已过期";
  initiatorId?: string;
  initiator: string;
  preference: string;
  tags: string[];
  description: string;
};

export type LostFoundEntry = {
  id: string;
  kind: "丢失" | "捡到";
  itemName: string;
  location: string;
  time: string;
  feature: string;
  status: "寻找中" | "待认领" | "认领中" | "已找回" | "已认领" | "已归还" | "已关闭" | "已过期";
  createdAt?: string;
  expiresAt?: string;
  returnedAt?: string;
  thankMessage?: string;
  publisher: string;
  publisherId?: string;
  imageTone: "mint" | "blue" | "gold" | "coral" | "slate";
  description: string;
  claimTip: string;
};

export type TreeholeEntry = {
  id: string;
  anonymousName: string;
  mood: string;
  content: string;
  fullContent: string;
  createdAt: string;
  resonance: number;
  comments: number;
  anonymous: boolean;
  mockComments: string[];
};

export const marketCategories = ["全部", "教材资料", "数码产品", "宿舍好物", "服饰鞋包", "其他"];
export const errandTypes = ["全部", "取快递", "带饭", "打印", "送东西", "排队", "其他"];
export const errandStatuses = ["待接单", "全部", "进行中", "已完成", "已取消", "已过期"];
export const skillTypes = ["全部", "游戏陪玩", "PPT", "美工修图", "英语口语", "编程答疑", "摄影", "简历修改"];
export const buddyTypes = ["全部", "饭搭子", "图书馆搭子", "运动搭子", "游戏搭子", "拍照搭子", "学习搭子", "已过期"];
export const lostFoundKinds = ["全部", "我丢了", "我捡到"];
export const lostFoundStatuses = ["活跃", "全部", "寻找中", "待认领", "认领中", "已归还", "已认领", "已关闭"];
export const treeholeMoods = ["全部", "吐槽", "求安慰", "开心", "迷茫", "恋爱", "学习压力", "宿舍关系"];

export const marketGoods: MarketGood[] = [
  {
    id: "fg-market-001",
    title: "九成新英语语言学教材，重点页有铅笔标注",
    price: "¥48",
    originalPrice: "原价 ¥89",
    condition: "九成新",
    category: "教材资料",
    location: "图书馆正门",
    sellerId: "u-chen",
    sellerName: "陈同学",
    sellerInitials: "陈",
    listedAt: "12 分钟前",
    tags: ["可小刀", "同校优先", "今晚可取"],
    coverTone: "blue",
    description: "英语专业课用书，重点页有轻微铅笔标注，书脊完好。适合下学期提前预习或补资料。",
    safetyTip: "建议在图书馆、饭堂门口等公共区域面交，不提前转账。",
  },
  {
    id: "fg-market-002",
    title: "宿舍可夹式小台灯，三档亮度",
    price: "¥26",
    originalPrice: "原价 ¥49",
    condition: "八成新",
    category: "宿舍好物",
    location: "宿舍区楼下",
    sellerId: "u-wu",
    sellerName: "吴同学",
    sellerInitials: "吴",
    listedAt: "38 分钟前",
    tags: ["自提", "今晚可取"],
    coverTone: "mint",
    description: "灯光正常，夹子稳，适合床边或桌面临时补光。毕业整理出闲置。",
    safetyTip: "见面时先试灯，再确认是否交易。",
  },
  {
    id: "fg-market-003",
    title: "四六级听力耳机，试音正常",
    price: "¥35",
    originalPrice: "原价 ¥69",
    condition: "七成新",
    category: "数码产品",
    location: "教学楼附近",
    sellerId: "u-lin",
    sellerName: "林同学",
    sellerInitials: "林",
    listedAt: "今天 14:20",
    tags: ["可小刀", "同校优先"],
    coverTone: "slate",
    description: "考试用耳机，最近试音正常。外壳有一点使用痕迹，介意慎拍。",
    safetyTip: "建议当场试音，不要通过陌生链接支付。",
  },
  {
    id: "fg-market-004",
    title: "iPad Air 5 保护壳，带支架",
    price: "¥45",
    originalPrice: "原价 ¥89",
    condition: "九成新",
    category: "数码产品",
    location: "图书馆正门",
    sellerId: "u-wang",
    sellerName: "王同学",
    sellerInitials: "王",
    listedAt: "2 小时前",
    tags: ["可小刀", "同校优先"],
    coverTone: "blue",
    description: "买错型号了，iPad Air 5 专用，带支架功能，磁吸很强。",
    safetyTip: "建议当面试用，确认型号无误再交易。",
  },
  {
    id: "fg-market-005",
    title: "法学案例分析教材，有笔记标注",
    price: "¥35",
    originalPrice: "原价 ¥68",
    condition: "九成新",
    category: "教材资料",
    location: "图书馆正门",
    sellerId: "u-li",
    sellerName: "李同学",
    sellerInitials: "李",
    listedAt: "1 小时前",
    tags: ["可小刀", "同校优先"],
    coverTone: "gold",
    description: "法学核心课程教材，重点案例有详细笔记标注，适合下学期使用。",
    safetyTip: "建议在图书馆等公共区域面交，不提前转账。",
  },
  {
    id: "fg-market-006",
    title: "篮球护腕一对，运动课用过两次",
    price: "¥15",
    originalPrice: "原价 ¥32",
    condition: "九成新",
    category: "其他",
    location: "操场入口",
    sellerId: "u-wu",
    sellerName: "吴同学",
    sellerInitials: "吴",
    listedAt: "昨天",
    tags: ["自提", "九成新"],
    coverTone: "gold",
    description: "运动课买的，后来基本没用。弹性还可以，洗过晾干。",
    safetyTip: "二手贴身用品请自行判断卫生情况。",
  },
  {
    id: "fg-market-007",
    title: "闲置帆布包，容量大",
    price: "¥18",
    originalPrice: "原价 ¥45",
    condition: "八成新",
    category: "服饰鞋包",
    location: "饭堂附近",
    sellerId: "u-wu",
    sellerName: "吴同学",
    sellerInitials: "吴",
    listedAt: "2 小时前",
    tags: ["可小刀", "自提"],
    coverTone: "coral",
    description: "容量够放书和水杯，包身干净，有一点自然使用痕迹。",
    safetyTip: "平台只展示信息，不提供担保或售后。",
  },
  {
    id: "fg-market-008",
    title: "英语四级真题集，附答案解析",
    price: "¥25",
    originalPrice: "原价 ¥58",
    condition: "九成新",
    category: "教材资料",
    location: "图书馆正门",
    sellerId: "u-chen",
    sellerName: "陈同学",
    sellerInitials: "陈",
    listedAt: "3 小时前",
    tags: ["可小刀", "同校优先"],
    coverTone: "blue",
    description: "四级真题集，附详细答案解析，有少量铅笔标注，适合备考使用。",
    safetyTip: "建议在图书馆等公共区域面交，不提前转账。",
  },
];

export const errandTasks: ErrandTask[] = [
  {
    id: "fg-errand-001",
    title: "北门快递点帮拿一个小件",
    type: "取快递",
    reward: "¥3",
    deadline: "18:20 前",
    from: "北门快递点",
    to: "图书馆门口",
    urgency: "较急",
    status: "待接单",
    publisherId: "u-lin",
    publisher: "林同学",
    description: "小件快递，取件码会在站内私信里发。希望不要拆包，送到图书馆门口即可。",
    safetyTip: "不要公开手机号、取件码截图或宿舍号，先站内沟通确认。",
  },
  {
    id: "fg-errand-002",
    title: "二饭带一份清淡晚饭到教学楼",
    type: "带饭",
    reward: "奶茶一杯",
    deadline: "今晚 18:50",
    from: "二饭三楼",
    to: "教学楼 B 座",
    urgency: "普通",
    status: "待接单",
    publisherId: "u-wu",
    publisher: "吴同学",
    description: "想带一份清淡一点的饭，具体窗口私信商量。费用线下当面结清。",
    safetyTip: "餐费和跑腿意向只做文本展示，平台不担保交易。",
  },
  {
    id: "fg-errand-003",
    title: "帮排队打印课程资料",
    type: "打印",
    reward: "¥5",
    deadline: "明早 9:30",
    from: "打印店",
    to: "教学楼 A 座",
    urgency: "很急",
    status: "已完成",
    publisherId: "u-chen",
    publisher: "陈同学",
    description: "资料 PDF 可私信发，页数不多。希望上课前送到教室门口。",
    safetyTip: "资料内容如涉及隐私，请自行脱敏。",
  },
  {
    id: "fg-errand-004",
    title: "图书馆帮忙占座",
    type: "占座",
    reward: "¥2",
    deadline: "今晚 19:00",
    from: "图书馆三楼",
    to: "图书馆三楼",
    urgency: "普通",
    status: "待接单",
    publisherId: "u-li",
    publisher: "李同学",
    description: "今晚要去图书馆自习，帮忙占个靠窗的位置。费用线下当面结清。",
    safetyTip: "座位信息请私信沟通，不要公开具体位置。",
  },
  {
    id: "fg-errand-005",
    title: "帮忙取快递到教学楼",
    type: "取快递",
    reward: "¥4",
    deadline: "今天 17:00",
    from: "北门快递点",
    to: "教学楼 C 座",
    urgency: "较急",
    status: "进行中",
    publisherId: "u-wang",
    publisher: "王同学",
    description: "有一个快递到了，帮忙取一下送到教学楼C座一楼大厅。",
    safetyTip: "取件码会私信发给你，不要公开。",
  },
];

export const skillServices: SkillService[] = [
  {
    id: "fg-skill-001",
    title: "英语口语陪练，适合展示前热身",
    type: "英语口语",
    price: "奶茶一杯 / 40 分钟",
    providerId: "u-chen",
    providerName: "陈同学",
    providerInitials: "陈",
    rating: "4.8",
    praiseCount: 36,
    availableTime: "工作日晚间",
    tags: ["可线上", "同学院优先"],
    intro: "偏轻松练习，不做正式培训。适合课堂 presentation 前找语感。",
    note: "不提供考试保过、代写、代考等违规服务。",
  },
  {
    id: "fg-skill-002",
    title: "PPT 排版急救，帮你把展示稿理顺",
    type: "PPT",
    price: "¥15/页起",
    providerId: "u-wang",
    providerName: "王同学",
    providerInitials: "王",
    rating: "4.9",
    praiseCount: 52,
    availableTime: "周末可约",
    tags: ["接急单", "可线上"],
    intro: "主要做结构梳理、字体配色、版面统一。内容需要你自己提供。",
    note: "价格只是参考文本，实际不走平台支付。",
  },
  {
    id: "fg-skill-003",
    title: "王者开黑陪练，轻松局不上压力",
    type: "游戏陪玩",
    price: "免费互助",
    providerId: "u-wu",
    providerName: "吴同学",
    providerInitials: "吴",
    rating: "4.7",
    praiseCount: 28,
    availableTime: "晚上 21:00 后",
    tags: ["可语音", "轻松局"],
    intro: "主打轻松组队，不保证胜率，不接代练和账号交易。",
    note: "禁止外挂、赌博、账号买卖和诱导转账。",
  },
  {
    id: "fg-skill-004",
    title: "法学案例分析辅导",
    type: "学习辅导",
    price: "¥30/小时",
    providerId: "u-li",
    providerName: "李同学",
    providerInitials: "李",
    rating: "4.9",
    praiseCount: 45,
    availableTime: "工作日晚间",
    tags: ["法学", "案例分析", "考研"],
    intro: "帮你分析法学案例，梳理法律关系，适合备考和课程作业。",
    note: "只做辅导，不提供代写或保过承诺。",
  },
  {
    id: "fg-skill-005",
    title: "期末复习规划，帮你拆解四门课",
    type: "学习辅导",
    price: "免费互助",
    providerId: "u-lin",
    providerName: "林同学",
    providerInitials: "林",
    rating: "4.9",
    praiseCount: 42,
    availableTime: "工作日午后",
    tags: ["复习", "计划", "免费"],
    intro: "帮你把四门课拆成每天可执行的复习计划，附赠复盘模板。",
    note: "只做规划建议，不提供代写或保过承诺。",
  },
  {
    id: "fg-skill-006",
    title: "校园摄影约拍，记录美好瞬间",
    type: "摄影",
    price: "¥50/次",
    providerId: "u-wang",
    providerName: "王同学",
    providerInitials: "王",
    rating: "4.8",
    praiseCount: 31,
    availableTime: "周末全天",
    tags: ["摄影", "约拍", "校园"],
    intro: "校园写真、毕业照、活动跟拍，修图5张起。",
    note: "价格只是参考，具体费用私信商量。",
  },
];

export const buddyMatches: BuddyMatch[] = [
  {
    id: "fg-buddy-001",
    title: "今晚图书馆三楼安静自习",
    type: "图书馆搭子",
    time: "今晚 19:00",
    location: "图书馆三楼靠窗区",
    currentPeople: 1,
    targetPeople: 3,
    initiatorId: "u-chen",
    initiator: "陈同学",
    preference: "不限，安静复习就好",
    tags: ["打卡", "不聊天"],
    description: "目标是把阅读材料和展示稿过一遍，结束前互相打卡。",
  },
  {
    id: "fg-buddy-002",
    title: "周末羽毛球局",
    type: "运动搭子",
    time: "周六下午 3:00",
    location: "体育馆羽毛球场",
    currentPeople: 2,
    targetPeople: 4,
    initiatorId: "u-wu",
    initiator: "吴同学",
    preference: "会基本发球就行，轻松局",
    tags: ["运动", "轻松局"],
    description: "打完球可以一起去吃饭，主要是锻炼身体。",
  },
  {
    id: "fg-buddy-003",
    title: "二饭轻食窗口午饭搭子",
    type: "饭搭子",
    time: "明天 12:10",
    location: "二饭三楼",
    currentPeople: 2,
    targetPeople: 4,
    initiatorId: "u-wu",
    initiator: "吴同学",
    preference: "同年级优先，赶课也可以",
    tags: ["饭搭子", "轻松局"],
    description: "想试试新出的轻食档口，吃完可以一起去教学楼。",
  },
  {
    id: "fg-buddy-004",
    title: "考研英语复习搭子",
    type: "学习搭子",
    time: "每天晚上 7:00-9:00",
    location: "图书馆三楼",
    currentPeople: 1,
    targetPeople: 2,
    initiatorId: "u-lin",
    initiator: "林同学",
    preference: "考英语一或英语二都可以",
    tags: ["考研", "英语", "长期"],
    description: "互相监督背单词、做真题，每周复盘一次。",
  },
  {
    id: "fg-buddy-005",
    title: "法学案例讨论小组",
    type: "学习搭子",
    time: "周三晚上 7:00",
    location: "法学院自习室",
    currentPeople: 3,
    targetPeople: 6,
    initiatorId: "u-li",
    initiator: "李同学",
    preference: "法学专业，有案例分析基础",
    tags: ["法学", "案例分析", "学习"],
    description: "每周讨论一个经典案例，轮流主持，提升分析能力。",
  },
  {
    id: "fg-buddy-006",
    title: "周末校园摄影外拍",
    type: "摄影搭子",
    time: "周日下午 2:00",
    location: "校门口集合",
    currentPeople: 1,
    targetPeople: 3,
    initiatorId: "u-wang",
    initiator: "王同学",
    preference: "有相机或手机都可以，主要是玩",
    tags: ["摄影", "校园", "轻松"],
    description: "一起拍校园风景，互相学习构图和后期。",
  },
];

export const lostFoundEntries: LostFoundEntry[] = [
  {
    id: "fg-lost-001",
    kind: "捡到",
    itemName: "校园卡一张",
    location: "北门快递点附近",
    time: "今天 15:40",
    feature: "卡套透明，背面有一张便签",
    status: "待认领",
    publisher: "陈同学",
    publisherId: "u-chen",
    imageTone: "blue",
    description: "已经交到值班室，失主请带学生证或能证明身份的信息去认领。",
    claimTip: "认领时不要公开完整学号、手机号等隐私信息。",
  },
  {
    id: "fg-lost-002",
    kind: "丢失",
    itemName: "蓝色水杯",
    location: "图书馆门口",
    time: "今天下午 15:00 左右",
    feature: "蓝色保温杯，上面有贴纸",
    status: "寻找中",
    publisher: "李同学",
    publisherId: "u-li",
    imageTone: "slate",
    description: "可能落在图书馆门口或一楼座位附近，看到的话请站内私信。",
    claimTip: "提供线索即可，不需要索要或公开对方联系方式。",
  },
  {
    id: "fg-lost-003",
    kind: "捡到",
    itemName: "蓝牙耳机盒",
    location: "饭堂二楼",
    time: "今天中午",
    feature: "白色外壳，盒子上有贴纸",
    status: "待认领",
    publisher: "吴同学",
    publisherId: "u-wu",
    imageTone: "mint",
    description: "暂时放在饭堂服务台，认领时请说明贴纸图案。",
    claimTip: "请通过物品特征确认归属，不要冒领。",
  },
  {
    id: "fg-lost-004",
    kind: "丢失",
    itemName: "黑色折叠伞",
    location: "教学楼B座",
    time: "昨天下午",
    feature: "伞柄有磨损，伞套还在",
    status: "寻找中",
    publisher: "王同学",
    publisherId: "u-wang",
    imageTone: "slate",
    description: "可能落在教学楼B座一楼大厅或教室里，看到的话请站内私信。",
    claimTip: "提供线索即可，不需要索要或公开对方联系方式。",
  },
  {
    id: "fg-lost-005",
    kind: "捡到",
    itemName: "钥匙串",
    location: "操场入口",
    time: "今天早上",
    feature: "三把钥匙，有一个小挂件",
    status: "已归还",
    publisher: "林同学",
    publisherId: "u-lin",
    imageTone: "gold",
    description: "已经交到值班室，失主已经认领。",
    claimTip: "认领时请说明钥匙数量和挂件特征。",
  },
];

export const treeholeEntries: TreeholeEntry[] = [
  {
    id: "fg-tree-001",
    anonymousName: "今天不想上早八",
    mood: "吐槽",
    content: "早八路上看到大家都很困，突然觉得我们像一群低电量同学。",
    fullContent: "早八路上看到大家都很困，突然觉得我们像一群低电量同学。不是不想学习，就是希望早晨能多给我十分钟缓冲。",
    createdAt: "8 分钟前",
    resonance: 42,
    comments: 6,
    anonymous: true,
    mockComments: ["我懂，尤其是下雨天。", "带杯热豆浆会好一点。"],
  },
  {
    id: "fg-tree-002",
    anonymousName: "图书馆三楼的风",
    mood: "感慨",
    content: "每次坐在靠窗位置都能看到外面的树，突然觉得学习也没那么难。",
    fullContent: "每次坐在靠窗位置都能看到外面的树，突然觉得学习也没那么难。可能环境真的能影响心情吧。",
    createdAt: "34 分钟前",
    resonance: 68,
    comments: 9,
    anonymous: true,
    mockComments: ["图书馆三楼确实舒服。", "靠窗位是最好的治愈。"],
  },
  {
    id: "fg-tree-003",
    anonymousName: "饭堂阿姨",
    mood: "温暖",
    content: "今天打饭阿姨多给了一勺菜，突然觉得被世界温柔对待了。",
    fullContent: "今天打饭阿姨多给了一勺菜，突然觉得被世界温柔对待了。虽然只是一件小事，但能开心一整天。",
    createdAt: "1 小时前",
    resonance: 95,
    comments: 12,
    anonymous: true,
    mockComments: ["阿姨人真的很好。", "这种小事最治愈。"],
  },
  {
    id: "fg-tree-004",
    anonymousName: "考研人",
    mood: "焦虑",
    content: "还有三个月，感觉复习不完了，但还是要继续。",
    fullContent: "还有三个月，感觉复习不完了，但还是要继续。每天都在想放弃和坚持之间反复横跳。",
    createdAt: "2 小时前",
    resonance: 87,
    comments: 15,
    anonymous: true,
    mockComments: ["坚持就是胜利。", "每天进步一点点就够了。"],
  },
  {
    id: "fg-tree-005",
    anonymousName: "深夜操场",
    mood: "治愈",
    content: "跑完五圈坐在草地上看星星，突然觉得生活也没那么糟。",
    fullContent: "跑完五圈坐在草地上看星星，突然觉得生活也没那么糟。运动真的能让人开心起来。",
    createdAt: "3 小时前",
    resonance: 112,
    comments: 18,
    anonymous: true,
    mockComments: ["操场的星星确实好看。", "运动是最好的解压方式。"],
  },
];
