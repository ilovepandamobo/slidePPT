import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseOutline,
  suggestPageSplit,
  inferPresentationTitle,
  hasExplicitPageMarkers,
} from "./outline";

const JOINSPARK_SNIPPET = `第1页：封面
核心内容
●主标题：JoinSpark AI广告素材智能引擎
●副标题：全球社媒广告素材库数据独家联动
配图指引
●背景：蓝紫色科技感渐变

第2页：目录
核心内容
1.关于JoinSpark：出海营销智能素材专家
2.出海广告投放四大核心痛点
3.JoinSpark独家差异化优势

第3页：关于JoinSpark
核心内容
●产品定位：Pandamobo旗下聚焦出海营销场景

第4页：出海广告投放四大核心痛点
核心内容
1.废片率高：商用成功率仅10%
2.爆款复刻难：试错成本高`;

const PAGE5_TABLE = `第5页：JoinSpark独家差异化优势
核心内容
●标题：不止是AI生成工具，更是您的投放策略伙伴
●对比表（传统AI素材工具 vs JoinSpark）：
维度	传统AI素材工具	JoinSpark智能素材引擎
数据支撑	无行业数据，纯生成	全球社媒广告素材库10亿+广告素材独家联动
核心能力	仅素材生成	爆款洞察→拆解复刻→AI生成→效果优化全链路
成功率	行业平均10%	70%+投放级素材成功率
策略指导	无	AI广告策略报告+竞品投放洞察
团队协同	基础功能	AI无限画布+项目化管理+团队素材库
价值交付	交付素材	交付投放效果与ROI提升
配图指引
●JoinSpark优势项用蓝色背景突出
●右侧添加"全链路闭环"示意图`;

const JOINSPARK_FIVE_PAGES = `${JOINSPARK_SNIPPET}\n\n${PAGE5_TABLE}`;

describe("parseOutline", () => {
  it("parses 第N页 format into exact page count", () => {
    const pages = parseOutline(JOINSPARK_SNIPPET);
    assert.equal(pages.length, 4);
    assert.equal(pages[0].pageType, "cover");
    assert.equal(pages[0].title, "封面");
    assert.ok(pages[0].content.includes("JoinSpark AI"));
    assert.equal(pages[1].pageType, "toc");
    assert.ok(pages[1].content.includes("关于JoinSpark"));
    assert.equal(pages[2].title, "关于JoinSpark");
    assert.ok(pages[3].title.includes("痛点"));
  });

  it("puts 配图指引 into notes", () => {
    const pages = parseOutline(JOINSPARK_SNIPPET);
    assert.ok(pages[0].notes?.includes("配图指引"));
    assert.ok(pages[0].notes?.includes("蓝紫色"));
  });

  it("does not split TOC numbered items into separate pages", () => {
    const split = suggestPageSplit(parseOutline(JOINSPARK_SNIPPET));
    assert.equal(split.length, 4);
  });

  it("detects explicit 第N页 markers", () => {
    assert.equal(hasExplicitPageMarkers(JOINSPARK_SNIPPET), true);
    assert.equal(hasExplicitPageMarkers("# 标题\n内容"), false);
  });

  it("keeps 5 pages when user defines 第1-5页 including table-heavy page 5", () => {
    const pages = parseOutline(JOINSPARK_FIVE_PAGES);
    assert.equal(pages.length, 5);
    assert.equal(pages[4].title, "JoinSpark独家差异化优势");
    assert.ok(pages[4].content.includes("对比表"));
    assert.ok(pages[4].content.includes("价值交付"));

    const strict = suggestPageSplit(pages, { strictPageBoundaries: true });
    assert.equal(strict.length, 5);
    assert.ok(!strict.some((p) => /续\d*/.test(p.title)));

    const loose = suggestPageSplit(pages);
    assert.equal(loose.length, 5);
    assert.ok(!loose.some((p) => /续\d*/.test(p.title)));
  });
});

const TABOOLA_PARA = `Taboola2026 H2开单奖励：为鼓励更多销售参与开拓Taboola客户自2026年6月1日起，签约Taboola新客，并开始消费的销售(或Upsell成功的am）将会获得精美的taboola运动包一个！数量有限先到先得！`;

const ZHUANZHENG_SNIPPET = `第一页 封面
生成封面页。标题为"2026转正述职报告"。页面包含以下信息：事业部：海外互联网事业部。
第二页 目录页
生成目录页，标题为"目录"。目录包含六项：1、自我介绍；2、工作内容及完成情况。
第三页 自我介绍
生成自我介绍页。现任职位：数传海外互联网自投业务部-客户经理（AM）；姓名：牛绍斌。
第十七页 结尾页
生成结尾页，内容为"感谢聆听 / Q&A"。`;

const ENGLISH_SLIDE_MD = `# JoinMC for Automotive Dealers in Indonesia
## 17-slide PowerPoint generation brief

### Instructions for the slide generator

Build an editable 16:9 PowerPoint in English.

### Slide 01 — JoinMC for Automotive Dealers in Indonesia

**Slide copy**

**JoinMC for Automotive Dealers in Indonesia**

### Slide 02 — WhatsApp Business at a Glance

**Slide copy**

**WhatsApp Business at a Glance**

### Slide 03 — WhatsApp in Indonesia

**Slide copy**

**WhatsApp in Indonesia**
`;

const WHATSAPP_NUMERIC_SLIDE_SNIPPET = `# 航旅出海 WhatsApp 行业通案

### 原稿改版对照

| 长安原稿 | 航旅通案 |
|---|---|

## 第一章　平台

### 01　封面｜航空公司出海 WhatsApp 行业方案

- **上屏**　主标题

### 02　目录

- **上屏**　01 WhatsApp

### 03　WhatsApp Business Platform 产品简介

- **上屏**　定位一句话

### A　拉美市场｜替换区域页

- **上屏**　巴西数据
`;

describe("parseOutline ### 01 numeric slide headers (航旅通案)", () => {
  it("山东 31 页稿：忽略章节 ## 01、含 ### 30–31", () => {
    const raw = readFileSync(
      new URL("../../exports/shandong-whatsapp-31-outline.md", import.meta.url),
      "utf8"
    );
    const pages = parseOutline(raw);
    assert.equal(pages.length, 31);
    assert.equal(pages[0].title.includes("山东航空"), true);
    assert.equal(pages[30].title.includes("试点"), true);
  });

  it("splits only ### 01–25 / A–D lines, not every markdown ###", () => {
    assert.equal(hasExplicitPageMarkers(WHATSAPP_NUMERIC_SLIDE_SNIPPET), true);
    const pages = parseOutline(WHATSAPP_NUMERIC_SLIDE_SNIPPET);
    assert.equal(pages.length, 4);
    assert.equal(pages[0].title, "封面|航空公司出海 WhatsApp 行业方案");
    assert.equal(pages[1].title, "目录");
    assert.ok(pages[0].content.includes("主标题"));
    assert.equal(pages[3].title.includes("拉美市场"), true);
  });
});

describe("parseOutline english Slide NN markdown headers", () => {
  it("parses ### Slide NN as page boundaries, not every markdown heading", () => {
    assert.equal(hasExplicitPageMarkers(ENGLISH_SLIDE_MD), true);
    const pages = parseOutline(ENGLISH_SLIDE_MD);
    assert.equal(pages.length, 3);
    assert.equal(pages[0].title, "JoinMC for Automotive Dealers in Indonesia");
    assert.equal(pages[1].title, "WhatsApp Business at a Glance");
    assert.equal(pages[2].title, "WhatsApp in Indonesia");
    assert.ok(pages[0].content.includes("JoinMC for Automotive"));
  });
});

describe("parseOutline chinese ordinal pages", () => {
  it("parses 第一页 / 第二页 format without colon", () => {
    const pages = parseOutline(ZHUANZHENG_SNIPPET);
    assert.equal(pages.length, 4);
    assert.equal(pages[0].pageType, "cover");
    assert.equal(pages[0].title, "封面");
    assert.ok(pages[0].content.includes("2026转正述职报告"));
    assert.equal(pages[1].pageType, "toc");
    assert.equal(pages[1].title, "目录页");
    assert.equal(pages[2].title, "自我介绍");
    assert.equal(pages[3].pageType, "ending");
    assert.equal(pages[3].title, "结尾页");
  });

  it("detects 第一页 as explicit page markers", () => {
    assert.equal(hasExplicitPageMarkers(ZHUANZHENG_SNIPPET), true);
    assert.equal(
      suggestPageSplit(parseOutline(ZHUANZHENG_SNIPPET), {
        strictPageBoundaries: true,
      }).length,
      4
    );
  });
});

describe("parseOutline plain brief default", () => {
  it("对比表单页：文末「排版」进 notes，不拆成两页", () => {
    const raw = readFileSync(
      new URL(
        "./outline/fixtures/whatsapp-compare-single-slide.txt",
        import.meta.url
      ),
      "utf8"
    );
    const pages = parseOutline(raw);
    assert.equal(pages.length, 1);
    assert.ok(pages[0].content.includes("对比维度"));
    assert.ok(pages[0].notes?.includes("排版设计"));
    assert.ok(pages[0].notes?.includes("三列表格居中"));
  });
});

describe("parseOutline layout directive brief (排版指令)", () => {
  it("蒙牛两页稿按两段排版指令分页，不按空行拆成多页", () => {
    const raw = readFileSync(
      new URL("./outline/fixtures/mengniu-two-slide-brief.txt", import.meta.url),
      "utf8"
    );
    const pages = parseOutline(raw);
    assert.equal(pages.length, 2);
    assert.ok(pages[0].content.includes("公域运营获取互动"));
    assert.ok(pages[0].notes?.includes("排版设计"));
    assert.ok(pages[1].content.includes("拓展能力"));
    assert.ok(pages[1].content.includes("PandaMobo"));
    assert.equal(hasExplicitPageMarkers(raw), false);
  });

  it("leading # 文档标题不阻断两段排版指令分页", () => {
    const raw = readFileSync(
      new URL("./outline/fixtures/mengniu-two-slide-brief.txt", import.meta.url),
      "utf8"
    );
    const pages = parseOutline(`# 蒙牛方案\n\n${raw}`);
    assert.equal(pages.length, 2);
    assert.ok(pages[0].content.includes("公域运营获取互动"));
    assert.ok(pages[1].content.includes("PandaMobo"));
  });
});

describe("parseOutline freeform", () => {
  it("keeps full paragraph when pasted without 第N页 markers", () => {
    const pages = parseOutline(TABOOLA_PARA);
    assert.equal(pages.length, 1);
    assert.equal(pages[0].title, "Taboola2026 H2开单奖励");
    assert.ok(pages[0].content.includes("数量有限先到先得"));
    assert.ok(pages[0].content.includes("Upsell成功的am"));
    assert.equal(pages[0].content.length, TABOOLA_PARA.length);
  });
});

describe("parseOutline format tolerance", () => {
  it("parses 第1页封面 without colon or space after 页", () => {
    const pages = parseOutline("第1页封面\n内容A\n第2页目录\n内容B");
    assert.equal(pages.length, 2);
    assert.equal(pages[0].title, "封面");
    assert.equal(pages[1].title, "目录");
  });

  it("parses spaced 第 N 页 format (12-page style)", () => {
    const sample = `第 1 页：封面
标题：JoinSpark
第 2 页：目录
内容：A`;
    assert.equal(parseOutline(sample).length, 2);
  });

  it("parses fullwidth digits 第１页", () => {
    const pages = parseOutline("第１页：封面\n第２页：目录");
    assert.equal(pages.length, 2);
  });

  it("parses English Page N headers", () => {
    const pages = parseOutline("Page 1: Cover\nBody\nPage 2: TOC\nItems");
    assert.equal(pages.length, 2);
    assert.equal(pages[0].title, "Cover");
  });

  it("parses bracket markers 【第1页】", () => {
    const pages = parseOutline("【第1页】封面\n内容\n【第2页】目录\n内容");
    assert.equal(pages.length, 2);
  });

  it("parses markdown ## 第 N 页｜title format (WhatsApp outline)", () => {
    const sample = `# Doc title

## 第 1 页｜目录页

**页面标题**
Hello World

**排版设计**
Green background

---

## 第 2 页｜现状页

**页面标题**
Second slide`;
    const pages = parseOutline(sample);
    assert.equal(pages.length, 2);
    assert.equal(pages[0].title, "Hello World");
    assert.equal(pages[1].title, "Second slide");
  });

  it("treats 一、页面文案 + 二、排版设计 as one slide", () => {
    const raw = readFileSync(
      new URL("./outline/fixtures/shandong-single-slide.txt", import.meta.url),
      "utf8"
    );
    const pages = parseOutline(raw);
    assert.equal(pages.length, 1);
    assert.ok(
      pages[0].title.includes("JoinCompass") &&
        pages[0].title.includes("山东航空")
    );
    assert.ok(pages[0].content.includes("出行前"));
    assert.ok(pages[0].content.includes("WhatsApp"));
    assert.ok(pages[0].notes?.includes("排版设计"));
    assert.ok(pages[0].notes?.includes("四阶段场景横排"));
  });
});

describe("inferPresentationTitle", () => {
  it("extracts title from cover", () => {
    const pages = parseOutline(JOINSPARK_SNIPPET);
    const title = inferPresentationTitle(pages, JOINSPARK_SNIPPET);
    assert.ok(title.includes("JoinSpark"));
  });
});
