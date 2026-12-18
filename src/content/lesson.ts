/** 原创课程。只放审校过的文字和有限选项，渲染器不解释外部指令。 */
export const lessonId = "ssd-read-v1" as const;
export const lessonTitle = "SSD 怎样读出一个比特？";
export const samples = ["low", "high"] as const;
export type Sample = (typeof samples)[number];
export const topics = ["why", "analogy", "compare"] as const;
export type Topic = (typeof topics)[number];
export const topicLabels = { why: "看解答", analogy: "打个比方", compare: "换个角度" };
export const partIds = ["controller", "chip", "array", "cell", "wordline", "bitline", "sense", "output"] as const;
export type Part = (typeof partIds)[number];
export const stepNumbers = [1, 2, 3, 4] as const;
export type Step = (typeof stepNumbers)[number];

type PartNote = { name: string; question: string; why: string; analogy: string; compare: string };
export const parts: Record<Part, PartNote> = {
  controller: {
    name: "主控",
    question: "主控怎么知道数据在哪儿？",
    why: "电脑发来的是逻辑地址。主控查映射表，找到对应的闪存位置，再向那颗芯片发出读命令。",
    analogy: "主控像图书管理员。你报出书名，它查目录，找到书架和页码。",
    compare: "主控安排读哪一页，还负责纠错等工作。保存电荷、检测位线信号的是闪存芯片内部的器件。",
  },
  chip: {
    name: "NAND 芯片",
    question: "一颗芯片只存一个比特吗？",
    why: "你看到的黑色封装里可以有多片硅晶粒。每片都含有大量存储单元和配套电路，我们只追踪其中一个单元。",
    analogy: "把黑色封装想成一栋楼，楼里有很多层储物柜。一个存储单元只相当于其中一个小格。",
    compare: "整块 SSD 还包括主控、电路板等。NAND 芯片负责保存数据，单元和读出电路都藏在芯片里面。",
  },
  array: {
    name: "存储阵列",
    question: "为什么要排成阵列？",
    why: "许多单元共享线路。字线让一组单元一起接受读电压，不同位线上的感测电路能同时判断许多位。",
    analogy: "想象一排排座位。先找到某一排，再沿各列观察座位。图中把立体阵列摊平，方便看清连接。",
    compare: "真实芯片常把单元串起来，并在竖直方向堆叠多层。图上的方格只表示位置，不代表实际尺寸或层数。",
  },
  cell: {
    name: "存储单元",
    question: "断电后，它为什么还能记住数据？",
    why: "绝缘层把电荷限制在存储区域里。电荷改变晶体管开始明显导通所需的栅极电压，也就是阈值电压。断电后电荷仍能保留一段很长的时间。",
    analogy: "把阈值想成门闩的阻力。用相同的力推两扇门，一扇能开，另一扇推不开。读的时候只试一试。",
    compare: "SLC 用两个阈值区间编码 1 比特。TLC 有 8 个区间，存 3 比特。QLC 有 16 个区间，存 4 比特。堆叠层数是另一回事。",
  },
  wordline: {
    name: "字线",
    question: "为什么其他单元也要打开？",
    why: "一串单元共用同一条通路。未选中的单元加较高的通过电压，让它们导通。这样，整串通不通主要取决于目标单元。",
    analogy: "一排门串在走廊里。先把其他门都打开，再用固定的力推目标门，就能判断它是否挡住去路。",
    compare: "字线把电压施加到栅极，位线把通路的电信号送到感测电路。字线上的读电压与单元的阈值是两个量。",
  },
  bitline: {
    name: "位线",
    question: "电路怎样察觉单元导通了？",
    why: "在这个电压感测例子里，先给位线充电。通路导通时位线会放电，电压下落。通路关断时，位线电压保持较高。",
    analogy: "把位线想成预先装好水的量杯。打开底部的通路，水位就下降。读出电路只需在约定时刻比较水位。",
    compare: "位线上短暂的电压变化只用于读出。真正长期保存信息的是单元内的电荷，读一次不会把这些电荷放光。",
  },
  sense: {
    name: "读出电路",
    question: "它怎么把电压变成 0 或 1？",
    why: "这里用感测放大器比较位线电压与判决基准，再把比较结果锁存为一位。芯片里有很多这样的电路，可以并行工作。",
    analogy: "像一把带刻线的尺子。等到规定时刻，观察水面在刻线上方还是下方，再把结果记下来。",
    compare: "字线上的读电压用来试探单元能否导通。读出电路的判决基准用来比较位线信号。两处基准的作用不同。",
  },
  output: {
    name: "读出结果",
    question: "读到这一位，电脑就收到数据了吗？",
    why: "它只是页缓冲区中许多位里的一位。通常还要传给主控进行纠错、重组，最后才把请求的数据交给电脑。",
    analogy: "这就像认出了书里一个字。还要把一整行拼起来并检查错字，才能交给读者。",
    compare: "本课约定低阈值读作 1，高阈值读作 0。实际器件的编码与读出方法可以不同，多比特单元还要区分更多区间。",
  },
};

type LessonStep = {
  label: string; title: string; scene: string; focus: Part; visible: readonly Part[];
  explain: (sample: Sample) => string;
};
export const steps: Record<Step, LessonStep> = {
  1: {
    label: "找芯片", title: "数据藏在黑色芯片里", scene: "整块固态硬盘",
    focus: "chip", visible: ["controller", "chip"],
    explain: () => "主控先找到存数据的 NAND 闪存芯片。芯片通常按页读取，我们只跟踪其中一位。",
  },
  2: {
    label: "看单元", title: "电荷改变了导通的门槛", scene: "芯片内部 · 局部放大",
    focus: "cell", visible: ["array", "cell", "sense"],
    explain: (sample) => sample === "low"
      ? "放大其中一格。这个单元存的电子较少，导通所需的电压也较低。这道门槛叫阈值。"
      : "同样大小的单元，存的电子更多。这时需要更高的栅极电压才能导通，阈值也就更高。",
  },
  3: {
    label: "试通路", title: "用同一个电压试一试", scene: "一串单元 · 电路简图",
    focus: "wordline", visible: ["bitline", "wordline", "cell"],
    explain: (sample) => sample === "low"
      ? "字线加上读电压。它高于单元的阈值，整串导通，预先充了电的位线开始放电。"
      : "字线加上同样的读电压。它低于单元的阈值，通路断开，位线电压仍然较高。",
  },
  4: {
    label: "读结果", title: "读出电路判出一个比特", scene: "感测与锁存 · 电压示意",
    focus: "sense", visible: ["bitline", "sense", "output"],
    explain: (sample) => sample === "low"
      ? "到取样时刻，位线电压已落到判决基准下方。本例把结果记为 1。换个高阈值样本，看看哪条线变了。"
      : "到取样时刻，位线电压还在判决基准上方。本例把结果记为 0。比较两个样本，读电压始终相同。",
  },
};
export const sampleNames = { low: "低阈值", high: "高阈值" };
export const modelNote = "这里用单比特单元（SLC）演示两个阈值区间。常见的 TLC、QLC 每个单元可存 3、4 比特，分别有 8、16 个区间。单元存几位与芯片堆叠几层是两回事。";
export const scopeNote = "图中简化了单元串、选择管和时序。切换样本是在比较两个已写好的单元，读操作本身不会改写数据。";

export function detail(step: Step, part: Part, sample: Sample, topic: Topic) {
  if (step === 3 && part === "cell" && topic === "why") {
    return sample === "low"
      ? "存储区里的电子较少，阈值低于读电压，沟道可以导通。这里流过的是沟道电流，存储区里的电子仍被绝缘层隔开。"
      : "存储区里的电子较多，阈值高于读电压，沟道没有明显导通。位线就无法沿这串单元放电。";
  }
  return parts[part][topic];
}

export function question(step: Step, part: Part) {
  return step === 3 && part === "cell" ? "电流会把存储区的电子带走吗？" : parts[part].question;
}
