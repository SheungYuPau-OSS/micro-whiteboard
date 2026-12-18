import { type Step, type Sample, type Part } from "../content/lesson.ts";

/**
 * Original vector drawings. All markup here is authored in the project.
 * Only bounded local geometry and the two known sample variants enter SVG.
 * A visible HTML button duplicates each tappable drawing for keyboard users.
 */
type Hotspot = readonly [part: Part, x: number, y: number];
type Picture = { body: string; buttons: Hotspot[]; description: string };
const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join("");
const gold = "#ffd079", mint = "#60f3d1", faded = "#97b7c9", ink = "#0d2033";
const defs = `<defs>
  <linearGradient id="board" x2="0.25" y2="1">
    <stop stop-color="#258f8d"/><stop offset="1" stop-color="#105568"/>
  </linearGradient>
  <linearGradient id="package" x1="0.2" y1="0" x2="0.85" y2="1">
    <stop stop-color="#40576d"/><stop offset="1" stop-color="#16293f"/>
  </linearGradient>
  <linearGradient id="pin" x2="1" y2=".5">
    <stop stop-color="#b77d36"/><stop offset=".62" stop-color="#ffe1a3"/><stop offset="1" stop-color="#e69e41"/>
  </linearGradient>
  <linearGradient id="slab" y2="1" x2="0">
    <stop stop-color="#423d80"/><stop offset="1" stop-color="#283759"/>
  </linearGradient>
  <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
    <circle cx="1" cy="1" r=".72" fill="#a7d2e7" opacity=".17"/>
  </pattern>
  <radialGradient id="flare">
    <stop stop-color="#fff4c8"/><stop offset="1" stop-color="#ffbd3a" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="360" height="232" fill="url(#dots)"/>`;

// A single progress number controls every moving mark. No independent CSS clocks.
function pulse(path: string, color = mint, width = 3) {
  return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"
    pathLength="1000" stroke-dasharray="85 1000" data-sweep="true" pointer-events="none"/>`;
}
function line(path: string, color = faded, attrs = "") {
  return `<path d="${path}" fill="none" stroke="${color}" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" ${attrs}/>`;
}
function wire(path: string, x: number, y: number, part: Part) {
  return `<g data-focus="${part}">${line(path, "currentColor")}
    <circle cx="${x}" cy="${y}" r="5.5" fill="${ink}" stroke="currentColor" stroke-width="1.2"/>
    <circle cx="${x}" cy="${y}" r="2.3" fill="currentColor"/></g>`;
}
function label(text: string, x: number, y: number, size = 15, color = "#e8f5ff") {
  return `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-weight="600" fill="${color}">${text}</text>`;
}

function chip(x: number, y: number, width: number, height: number, part: Part, mark: string, primary: boolean) {
  return `<g transform="translate(${x} ${y})" data-part="${part}">
    ${repeat(8, i => `<rect x="${4 + i * (width - 8) / 8}" y="-3" width="3" height="${height + 10}" rx="1.1" fill="#b6cfcd" opacity=".73"/>`)}
    <rect y="6" width="${width}" height="${height}" rx="3.8" fill="#06152a"/>
    <rect width="${width}" height="${height}" rx="3.8" fill="url(#package)" stroke="#718b9d" stroke-width=".9"/>
    <circle cx="6" cy="6" r="1.75" fill="#95aebf"/>
    ${label(mark, width / 2, height / 2 + 3, mark === "NAND" ? 13 : 10, "#deeaf0")}
    ${repeat(3, i => `<rect x="${width / 2 - 12 + i*8}" y="${height / 2 + 10}" width="5" height="1.4" rx=".7" fill="#7291a6"/>`)}
    ${primary ? `<rect x="-3" y="-3" width="${width + 6}" height="${height + 6}" rx="6" class="outline" data-focus="${part}"/>` : ""}
  </g>`;
}

function drive(): Picture {
  const shape = "M2 0 H278 V25 A11 11 0 0 0 278 47 V76 H2 Z";
  const path = "M104 44 h10 l7 -7 h14";
  return {
    buttons: [["controller", 73, 195], ["chip", 245, 33]],
    description: "一块固态硬盘。左侧的主控沿线路访问右侧两块 NAND 闪存封装中的一块。",
    body: `<g transform="matrix(1.067 -.161 .289 1.077 19 101)">
      <path d="${shape}" fill="#081423" transform="translate(-2 11)" opacity=".68"/>
      <path d="${shape}" fill="#0c384a" transform="translate(0 6)" stroke="#356075" stroke-width="1.2"/>
      <path d="${shape}" fill="url(#board)" stroke="#6fb9ba" stroke-width="1.2"/>
      <path d="M278 21 A15 15 0 0 0 278 51" stroke="url(#pin)" fill="none" stroke-width="6"/>
      <path d="M0 0 H18 V76 H0 V61 H8 V56 H0Z" fill="#0a3c4c"/>
      ${repeat(14, i => i !== 10 ? `<rect x="-2" y="${2+i*5.18}" width="16" height="3.7" rx=".9" fill="url(#pin)"/>` : "")}
      ${repeat(6, i => line(`M16 ${9+i*5} h${10+i*1.4} l7 7 h31 M105 ${25+i*4} h9 l8 -7 h89`,"#76e1c6", 'opacity=".52"'))}
      ${repeat(5, i => line(`M19 ${42+i*5} h${9+i} l9 9 h57 l8 -8 h95`,"#92efd7",'opacity=".38"'))}
      ${repeat(9, i => `<g transform="translate(${28+i*26} 5)"><rect width="9" height="4" fill="#bcd5dc" rx=".7"/><rect x="2" width="5" height="4" fill="#907251"/></g>`)}
      ${repeat(12, i => `<circle cx="${21 + i*21}" cy="71" r="1.6" fill="#0f4650" stroke="#edc989" stroke-width=".8"/>`)}
      ${repeat(4, i => `<g transform="translate(112 ${49+i*4.8})"><rect width="12" height="3" fill="#c4e0df"/><rect x="2" width="8" height="3" fill="#253944"/></g>`)}
      ${chip(50, 14, 52, 47, "controller", "CTRL", true)}
      ${chip(134, 11, 54, 53, "chip", "NAND", true)}
      ${chip(199, 11, 54, 53, "chip", "NAND", false)}
      ${line(path, gold)}${pulse(path, "#fff2b3", 3.6)}
      <circle r="12" fill="url(#flare)" data-travel="true" pointer-events="none"/>
      <rect x="32" y="20" width="10" height="15" rx="1.5" fill="#223543" stroke="#a6c3ca"/>
      <path d="M35 57h8m-4-4v8" stroke="#cef0eb" stroke-width="1.1"/>
    </g>
    ${wire("M108 140 v14 l-35 17 v9",108,140,"controller")}
    ${wire("M203 100 V74 L245 51 V43",203,100,"chip")}`,
  };
}

function memory(sample: Sample): Picture {
  return {
    buttons: [["array", 83, 28], ["cell", 268, 28], ["sense", 84, 205]],
    description: "芯片内的存储阵列有许多单元。右侧放大其中一格，栅极与沟道之间的绝缘区域可以留住电子。阵列下方另有读出电路。",
    body: `<g data-part="array">
      <rect x="19" y="57" width="130" height="103" rx="9" fill="#122d47" stroke="#74c0c4" stroke-width="1.5"/>
      ${repeat(7, col => line(`M${33+16.6*col} 63v104`,"#365c70"))}
      ${repeat(5, row => line(`M24 ${70+16.5*row}h120`,"#42637c"))}
      ${repeat(35, i => `<rect x="${27 + (i % 7)*16.6}" y="${64+Math.floor(i/7)*16.5}" width="11.8" height="11.8" rx="2.3" fill="${i===18 ? gold : "#397187"}" stroke="${i===18 ? "#fff3c4" : "#6395ab"}" stroke-width="1"/>`)}
      <rect x="23" y="61" width="122" height="85" rx="5" class="outline" data-focus="array"/>
    </g>
    <g data-part="sense">
      <rect x="24" y="151" width="120" height="19" rx="4" fill="url(#slab)" stroke="#a7b2ff"/>
      ${repeat(7, i => `<path d="M${28+i*16.65} 156h10l-5 9z" fill="#bcc9ff"/>`)}
      <rect x="22" y="149" width="124" height="23" rx="5" class="outline" data-focus="sense"/>
    </g>
    <g data-part="cell">
      <rect x="72" y="76" width="55" height="55" fill="transparent"/>
      <rect x="90.5" y="94.5" width="18" height="18" rx="4" fill="transparent" stroke="${gold}" stroke-width="2"/>
      ${line("M109 95 200 61 M109 112 200 180",gold,'stroke-dasharray="4 4" opacity=".9"')}
      ${pulse("M110 103H202",gold)}
      <circle r="12" fill="url(#flare)" data-travel="true" pointer-events="none"/>
      <rect x="195" y="55" width="150" height="132" rx="12" fill="#16354c" stroke="#5d94a6"/>
      <rect x="213" y="66" width="114" height="25" rx="4" fill="#8de5d5"/>
      ${label("栅极",270,84,15,ink)}
      <rect x="213" y="94" width="114" height="45" rx="4" fill="#43536a" stroke="#b9d5da"/>
      <rect x="217" y="99" width="106" height="35" rx="4" fill="#715335" stroke="${gold}"/>
      ${repeat(sample === "low" ? 1 : 5, i => {
        const cx = sample === "low" ? 270 : 231+i*19.5;
        return `<circle cx="${cx}" cy="116" r="8" fill="#ffe1a2"/><path d="M${cx-4} 116h8" stroke="#734612" stroke-width="1.8"/>`;
      })}
      <rect x="203" y="143" width="134" height="29" rx="5" fill="#33738c"/>
      <path d="M204 146h21v15h-21zM315 146h21v15h-21z" fill="#b6cedc"/>
      ${label("沟道",270,163)}
      <rect x="195" y="55" width="150" height="132" rx="12" class="outline" data-focus="cell"/>
    </g>
    ${wire("M84 42 V58",84,58,"array")}
    ${wire("M268 41 V56",268,56,"cell")}
    ${wire("M84 170 V191",84,170,"sense")}
    ${label("−  代表电子",270,211,15,gold)}`,
  };
}

function testing(sample: Sample): Picture {
  const on = sample === "low";
  const vt = on ? 53 : 120;
  const route = "M183 25H127V181";
  return {
    buttons: [["bitline", 54, 26], ["wordline", 48, 107], ["cell", 128, 205]],
    description: "字线给目标单元同一个读电压。串联的其他单元都导通。" + (on ? "目标单元阈值较低，整串导通。" : "目标单元阈值较高，通路断开。"),
    body: `<g data-part="bitline">
      ${line("M97 25H183 M127 25V46",mint,'style="stroke-width:3"')}
      <circle cx="127" cy="25" r="4.2" fill="${mint}"/>
      <circle cx="183" cy="25" r="3.5" fill="${mint}"/>
    </g>
    ${repeat(3, i => {
      const cy = 58+i*49;
      const chosen = i === 1;
      const color = chosen ? gold : faded;
      return `<g ${chosen ? 'data-part="cell"' : ""}>
        <rect x="107" y="${cy-17}" width="41" height="34" rx="6" fill="#233e52" stroke="${color}" stroke-width="1.5"/>
        ${line(`M115 ${cy-10} v20`,color,'style="stroke-width:3"')}
        ${line(`M127 ${cy-24} v16 m0 16 v16`,"#d5e8ee",'style="stroke-width:2.7"')}
        ${line(`M127 ${cy+8} l${chosen && !on?"12 -11":"0 -16"}`,chosen ? gold : mint,'style="stroke-width:3"')}
        ${chosen ? '<rect x="102" y="85" width="51" height="44" rx="8" class="outline" data-focus="cell"/>' :
          line(`M73 ${cy}H115`,faded) + label("通过",48,cy+5,14,"#c4d8e7")}
      </g>`;
    })}
    ${line("M127 178h48v3m-9 0h18m-15 4h12m-9 4h6","#c4d8e7")}
    <g data-part="wordline">
      ${line("M82 107H115",gold,'style="stroke-width:3"')}
      ${pulse("M82 107H115","#fff7de")}
    </g>
    ${pulse(on ? route : "M183 25H127V98", mint, 4)}
    ${wire("M146 119 164 138 V176 L151 193",146,119,"cell")}
    <g data-part="cell">
      <rect x="191" y="29" width="155" height="171" rx="11" fill="#163049" stroke="#4b6479"/>
      ${label("读电压",235,58,15)}
      <rect x="205" y="68" width="127" height="11" rx="5" fill="${ink}"/>
      <rect x="205" y="68" width="87" height="11" rx="5" fill="${mint}"/>
      <rect x="205" y="68" width="87" height="11" rx="5" data-voltage="true" fill="#fff" opacity=".5"/>
      ${label("单元阈值",241,106,15)}
      <rect x="205" y="116" width="127" height="11" rx="5" fill="${ink}"/>
      <rect x="205" y="116" width="${vt}" height="11" rx="5" fill="${gold}"/>
      ${line("M292 57V139",mint,'stroke-dasharray="3 4"')}
      ${label(on ? "整串导通" : "目标关断",268,170,19,on ? mint : gold)}
    </g>`,
  };
}

function sense(sample: Sample): Picture {
  const low = sample === "low";
  const trace = low ? "M31 81H81C112 81 100 150 141 150H162" : "M31 81H72Q110 82 160 86";
  return {
    buttons: [["bitline", 80, 31], ["sense", 210, 201], ["output", 295, 31]],
    description: "在取样时刻比较位线电压和判决基准。" + (low ? "电压下降到基准下方，锁存为 1。" : "电压保持在基准上方，锁存为 0。"),
    body: `<g data-part="bitline">
      <rect x="14" y="57" width="161" height="117" rx="10" fill="#142f47" stroke="#587488"/>
      ${repeat(4, i => line(`M32 ${82+i*20}h130`,"#254860"))}
      ${line("M30 68V162H165","#819aaf")}
      ${line("M30 115H169",gold,'stroke-dasharray="5 4"')}
      ${line(trace,mint,'style="stroke-width:3.5"')}${pulse(trace,"#ffffff",3)}
      <circle r="5" fill="#f4ffff" data-travel="true" pointer-events="none"/>
      ${line("M141 65V161","#e0f5ff",'stroke-dasharray="3 3"')}
      <circle cx="141" cy="${low?150:85}" r="4.5" fill="#f1ffff" stroke="#21998e" stroke-width="1.8"/>
      ${label("基准",59,108,14,gold)}
      ${label("取样时刻",90,196,14)}
      ${line("M118 189 L141 176 V165",faded)}
    </g>
    <g data-part="sense">
      ${line("M175 102h28 M175 132h28",faded,'style="stroke-width:2.6"')}
      <path d="M199 77 199 157 258 117Z" fill="url(#slab)" stroke="#b4c7ff" stroke-width="2"/>
      <path d="M199 77 199 157 258 117Z" class="outline" data-focus="sense"/>
      ${label("−",210,108,17)}${label("+",210,138,17)}
      ${line("M258 117h20",mint,'style="stroke-width:2.5"')}
      ${pulse("M258 117h20","#fff6d9")}
    </g>
    <g data-part="output">
      <rect x="277" y="80" width="62" height="74" rx="10" fill="${low ? "#174b4e" : "#4a412f"}" stroke="${low ? mint : gold}" stroke-width="2"/>
      ${label(low ? "1" : "0",308,135,50,low ? mint : gold)}
      ${label("锁存",308,178,15)}
    </g>
    ${wire("M80 44V62L67 80",67,80,"bitline")}
    ${wire("M210 188V163L226 126",226,126,"sense")}
    ${wire("M295 45V62L307 79",307,79,"output")}`,
  };
}

export function diagram(step: Step, sample: Sample): Picture {
  const picture = step === 1 ? drive() : step === 2 ? memory(sample) : step === 3 ? testing(sample) : sense(sample);
  return { ...picture, body: `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 360 232">${defs}${picture.body}</svg>` };
}
