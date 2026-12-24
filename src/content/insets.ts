import type { Part, Sample } from "./lesson.ts";

/** A lesson can offer a few relevant visual explanations per selection.
 * The host chooses a missing link, never markup, ordering or a learner profile. */
export const insetIds = ["map", "page", "charge", "threshold", "string", "discharge", "decision", "latch", "ecc"] as const;
export type Inset = (typeof insetIds)[number];
export const choices: Record<Part, readonly Inset[]> = {
  controller: ["map", "page", "ecc"],
  chip: ["page", "map"],
  array: ["page", "string"],
  cell: ["charge", "threshold", "string"],
  wordline: ["string", "threshold", "discharge"],
  bitline: ["discharge", "string", "decision"],
  sense: ["decision", "discharge", "latch"],
  output: ["latch", "decision", "ecc"],
};
export const labels: Record<Inset, string> = {
  map: "查地址", page: "看整页", charge: "存电荷", threshold: "试门槛", string: "串联",
  discharge: "位线放电", decision: "判高低", latch: "锁存", ecc: "纠错",
};

export type Sign = "address" | "table" | "row" | "channels" | "one" | "trap" | "field" | "barrier" |
  "probe" | "levels" | "switch" | "others" | "chain" | "full" | "path" | "level" | "sample" |
  "reference" | "bit" | "lock" | "held" | "buffer" | "check" | "host";
type Node = readonly [Sign, string];
type InsetContent = { title: string; nodes: readonly [Node, Node, Node]; note: string };

export function insetFor(inset: Inset, sample: Sample): InsetContent {
  const low = sample === "low";
  const bit = low ? "1" : "0";
  switch (inset) {
    case "map": return {
      title: "主控怎样找到那一页？",
      nodes: [["address", "逻辑地址"], ["table", "主控查表"], ["row", "定位到页"]],
      note: "电脑给出逻辑地址。主控查映射表，找到对应的闪存位置。同一逻辑地址的数据搬家后，表里的位置也会变。",
    };
    case "page": return {
      title: "为什么一页能读出很多位？",
      nodes: [["row", "选一行"], ["channels", "并行感测"], ["one", "跟踪一位"]],
      note: "图中一行代表同一条字线选中的一组单元。多条位线可以一起读，圈出的只是其中一路。这里用 SLC 举例。",
    };
    case "charge": return {
      title: "存下的电子怎样影响门槛？",
      nodes: [["trap", low ? "电子较少" : "电子较多"], ["field", low ? "抵消较弱" : "抵消较强"], ["barrier", low ? "门槛较低" : "门槛较高"]],
      note: low
        ? "存储区的负电荷较少，对栅极电场的抵消较弱。较小的栅压就能让沟道明显导通。电流走沟道，存储区仍被绝缘层隔开。"
        : "更多负电荷抵消栅极电场。要形成同样的沟道，就得把栅压抬得更高。这就是阈值升高，电子仍留在绝缘层内。",
    };
    case "threshold": return {
      title: "同一个读电压，为什么结果不同？",
      nodes: [["probe", "固定读电压"], ["levels", low ? "高过门槛" : "低于门槛"], ["switch", low ? "目标导通" : "目标关断"]],
      note: low
        ? "字线读电压高于单元的阈值。图中虚线越过了金色门槛，目标单元能导通。"
        : "字线读电压低于单元的阈值。虚线没变，金色门槛更高，目标单元没有明显导通。",
    };
    case "string": return {
      title: "只想读一个，为什么要开其他门？",
      nodes: [["others", "其余都通"], ["switch", low ? "目标导通" : "目标关断"], ["chain", low ? "整串导通" : "整串断开"]],
      note: "一串单元共用一条路。通过电压先让其他单元导通，" +
        (low ? "目标单元也通，电流便能流过整串。" : "只要目标单元挡住，整条路就断了。"),
    };
    case "discharge": return {
      title: "导通怎么会让电压降低？",
      nodes: [["full", "位线预充"], ["path", low ? "沿串放电" : "通路断开"], ["level", low ? "电压下降" : "仍然较高"]],
      note: low
        ? "把位线看成小电容。先给它充电，再断开充电源。整串导通后，位线向低电位端放电。电容大小几乎不变，电荷减少，位线电压下降。存储区里的电子仍被绝缘层隔开。"
        : "预充后断开充电源。这个样本中，目标单元阻断通路，位线在取样前几乎没放电，电压保持较高。对比之下，导通时位线上的电荷会减少，电压随之下降。",
    };
    case "decision": return {
      title: "取样时，电压在刻度的哪边？",
      nodes: [["sample", "定时取样"], ["reference", low ? "低于基准" : "高于基准"], ["bit", "判为 " + bit]],
      note: "到取样时刻，位线电压" + (low ? "低于判决基准" : "高于判决基准") + "，本例记为 " + bit +
        "。金色虚线是读出电路的比较基准，字线读电压则用来试探单元。",
    };
    case "latch": return {
      title: "电压又变了，刚读的位怎么办？",
      nodes: [["bit", "判为 " + bit], ["lock", "锁存结果"], ["held", "保留 " + bit]],
      note: "在取样时刻把判断结果锁进页缓冲区。即使位线为下次读取重新充电，这个临时结果也能保持到取走或覆盖。断电后仍靠单元保存数据。",
    };
    case "ecc": return {
      title: "怎样从一位回到电脑要的数据？",
      nodes: [["buffer", "汇集多位"], ["check", "校验纠错"], ["host", "交给电脑"]],
      note: "主控结合数据和冗余校验信息，在纠错能力内修正出错的位。校验通过后再重组数据交给电脑。超出能力时可能要重读或报错。",
    };
  }
}
