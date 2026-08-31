/**
 * Doc module — Markdown 语法系列教程 seed.
 *
 * A self-contained, idempotent tutorial series. It creates a "Markdown 教程"
 * category with several lesson documents, each with a handful of sections.
 * The content is authored in Markdown and converted to the Tiptap JSON the
 * reader renders (`markdownToTiptap`).
 *
 * Safe to call on every boot: it exits early if the category already exists.
 * Trigger it from the doc plugin when `DOC_SEED_TUTORIAL=true`.
 */
import { eq } from 'drizzle-orm'
import { db } from '~~/server/database'
import { docCategories, docDocs, docSections } from './schema'
import { markdownToTiptap } from '../utils/markdownToTiptap'

interface Lesson {
  title: string
  slug: string
  excerpt: string
  sections: { title: string; content: string }[]
}

const CATEGORY = {
  name: 'Markdown 教程',
  slug: 'markdown-tutorial',
  description: '一套完整的 Markdown 语法系列教程：从常用块级语法到行内样式，每课一个主题、独立成文。',
  icon: 'i-lucide-book-marked',
  sortOrder: 30,
  isActive: true
}

const LESSONS: Lesson[] = [
  {
    title: 'Markdown 简介',
    slug: 'markdown-intro',
    excerpt: '什么是 Markdown，为什么它如此流行，以及本系列你将学会什么。',
    sections: [
      {
        title: '什么是 Markdown',
        content: `# 什么是 Markdown

Markdown 是一种**轻量级标记语言**，由 John Gruber 在 2004 年设计，旨在用简洁的纯文本语法编写 **易读、易写** 的内容，并能被转换为 HTML。

它的核心思想是：让写作者**专注内容本身**，另外排版由一系列简单的符号约定来完成，例如 \`#\` 表示标题、\`**\` 表示粗体。

即便不经过任何渲染，它的纯文本本身也已经足够清晰。`
      },
      {
        title: '为什么用 Markdown',
        content: `# 为什么用 Markdown

- **易读**：即使没有渲染，纯文本也已足够清晰。
- **易写**：无需拖拽按钮，敲几个符号即可完成排版。
- **通用**：GitHub、博客、文档站、聊天工具普遍支持。
- **易移植**：它就是普通文本，方便版本管理与转换。

本系列将按照从**块级语法到行内语法**的顺序讲解：

1. 标题与段落
2. 文本样式
3. 列表
4. 链接与图片
5. 代码与代码块
6. 引用
7. 分隔线与进阶

---
从左侧目录进入下一课《标题与段落》开始吧。`
      }
    ]
  },
  {
    title: '标题与段落',
    slug: 'headings-paragraphs',
    excerpt: '学会用 # 定义六级标题，以及如何组织段落与换行。',
    sections: [
      {
        title: '标题',
        content: `# 标题（Heading）

使用 \`#\` 号加空格来创建标题，# 的数量决定级别，共 **六级**：

# 一级标题（#）
## 二级标题（##）
### 三级标题（###）
#### 四级标题（####）
##### 五级标题（#####）
###### 六级标题（######）

> 规范：**号后必须有一个空格**；建议一页只使用一个一级标题，当作全文总标题。`
      },
      {
        title: '段落与换行',
        content: `# 段落与换行

在 Markdown 中，**空行**用来分隔段落；同一段落内的相邻行会被合并。

例如这是
第一段的两行文字，它们会连成同一段。

而这一段与前一段之间有空行，所以是**独立的段落**。

---
**强制换行**有两种方式：

- 在行尾加 **两个空格** 再回车，仅换行但不另起段落；
- 直接插入一个**空行**，用于另起一段。`
      }
    ]
  },
  {
    title: '文本样式',
    slug: 'text-styles',
    excerpt: '粗体、斜体、删除线、行内代码——最常用的行内强调语法。',
    sections: [
      {
        title: '粗体、斜体与删除线',
        content: `# 文本样式

三种最常用的行内样式：

- **粗体**：\`**文字**\` 或 \`__文字__\` → **文字**
- *斜体*：\`*文字*\` 或 \`_文字_\` → *斜体*
- ~~删除线~~：\`~~文字~~\` → ~~删除线~~

它们可以组合使用，例如 \***粗斜体*** 由三个星号包裹：

\`***粗斜体***\` → ***粗斜体***

---
**用法建议：**

- 粗体：强调关键词与结论；
- 斜体：用于书名、外文术语；
- 删除线：标注过时或需要修改的信息。`
      },
      {
        title: '行内代码',
        content: `# 行内代码（Inline Code）

用**反引号**包裹需要以等宽字体显示的短内容：

- \`const x = 1\` 表示一段行内代码；
- 在句中混写，例如运行 \`npm install\` 即可安装依赖。

当内容本身含有反引号时，可以用**两个反引号**作为前后分隔：

\`\`内容里有一个 \` 也可以这样写\`\`

> 提示：行内代码适合短小的命令、变量、文件名；大段的代码请用**代码块**，见《代码与代码块》一课。`
      }
    ]
  },
  {
    title: '列表',
    slug: 'lists',
    excerpt: '有序列表、无序列表，以及它们的嵌套写法。',
    sections: [
      {
        title: '无序与有序列表',
        content: `# 列表

**无序列表**使用 \`-\`、\`*\` 或 \`+\` 加空格（通常用 \`-\`）：

- 列表项一
- 列表项二
- 列表项三

**有序列表**使用数字加 \`.\` 加空格：

1. 第一步
2. 第二步
3. 第三步

> 提示：有序列表的**实际书写数字不必连续**，渲染时都会按 1、2、3 … 显示，所以统一写成 \`1. \` 更易维护。`
      },
      {
        title: '嵌套列表',
        content: `# 嵌套列表

在某个列表项下**缩进一次**即可创建子列表：

- 一级项
  - 二级子项 A
  - 二级子项 B
- 回到一级

也可以混排有序与无序：

1. 初始化项目
   - 安装依赖
   - 配置环境
2. 编写代码
   - 前端
   - 后端

---
嵌套层级在渲染阅读器中会以缩进与符号清晰区分。`
      }
    ]
  },
  {
    title: '链接与图片',
    slug: 'links-images',
    excerpt: '插入超链接和图片，并查看在阅读器中的显示方式。',
    sections: [
      {
        title: '链接',
        content: `# 链接

链接语法：\`[显示文字](地址 "可选标题")\`

- 内链：[回到 Markdown 简介](./markdown-intro)
- 外链：[OpenAI](https://openai.com)
- 相对链接：\`./doc/1/1\` 可用于文档站内的章节跳转。

链接文字里也可以包含其它样式，例如 **[这是一个加粗链接](https://example.com)**。`
      },
      {
        title: '图片',
        content: `# 图片

图片语法：\`![替代文字](图片地址 "可选标题")\`

![示例图](https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=markdown%20logo%20blue&image_size=square)

- 与链接相比，图片在最前面多了一个 \`!\`；
- 替代文字（alt）在图片加载失败或无障碍阅读时非常有用；
- 正式使用时可把图片上传到文件服务，以相对路径引用。`
      }
    ]
  },
  {
    title: '代码与代码块',
    slug: 'code-blocks',
    excerpt: '用反引号围栏创建带语言的代码块，获得语法高亮。',
    sections: [
      {
        title: '代码块',
        content: `# 代码块

代码块用**三个反引号**包裹，并可在开头一行声明语言，以获得语法高亮：

\`\`\`javascript
function greet(name) {
  return "Hello, " + name + "!";
}
\`\`\`

在阅读器中，代码块会以等宽字体、独立成块的样式渲染。

---
**常见语言标识：** \`javascript\`、\`typescript\`、\`python\`、\`bash\`、\`sql\`、\`json\`、\`html\`。不声明语言时按纯文本展示。`
      },
      {
        title: '展示「代码块」本身',
        content: `# 在讲解中展示代码块

如果想讲解"一段代码块应该怎么写"，可以把那段代码块作为一个外层代码块的内容：

\`\`\`markdown
这是一段 Markdown 里的 Python 代码块：

    python
    print("hello, world")

写完收尾即可。
\`\`\`

这样读者就能看到代码块语法本身，而不是被渲染执行。上面这段就用到了「在外层代码块里写字面内容」的技巧。`
      }
    ]
  },
  {
    title: '引用',
    slug: 'blockquote',
    excerpt: '用 > 创建引用块，用于强调、注释或摘录。',
    sections: [
      {
        title: '引用块语法',
        content: `# 引用块

在行首加 \`>\` 加空格即可创建引用：

> 这是被引用的内容，用于强调一段观点或摘录。

引用块可以包含多个段落，段与段之间也要用 \`>\` 开头：

> 第一段。
>
> 第二段。

---
**嵌套引用**：使用多个 \`>\`：

> 外层引用
> > 内层引用

> 常见用途：提示框、注意事项、名人名言、批注。`
      }
    ]
  },
  {
    title: '分隔线与进阶',
    slug: 'rules-and-advanced',
    excerpt: '分隔线、转义字符，以及后续可以继续探索的高级主题。',
    sections: [
      {
        title: '分隔线与转义',
        content: `# 分隔线（Horizontal Rule）

在独立一行写 \`---\`（三个或更多 \`-\`）即可创建一条水平分隔线：

---

**转义字符**：当你想按原样显示某个 Markdown 符号时，在它前面加**反斜杠** \`\\\\\`：

- \\* 不是斜体标记，只是一个星号；
- \\[ 不是链接标记，只是一个方括号；
- \\# 不是标题标记，只是一个井号。`
      },
      {
        title: '下一步',
        content: `# 课时小结

恭喜你完成了本系列的核心课程！你已经掌握：

- 标题、段落、换行
- 粗体 / 斜体 / 删除线 / 行内代码
- 有序、无序、嵌套列表
- 链接与图片
- 代码块与引用块
- 分隔线与转义

**可以继续探索的主题：**

1. 表格（Table）——阅读器支持 Tiptap 表格节点
2. 任务列表（Task List）
3. 目录（Table of Contents）自动生成
4. HTML 与原语混排

---
本系列所有章节都可以在左侧目录跳转，祝你写作愉快！`
      }
    ]
  }
]

/**
 * Idempotent seed. Exits early when the tutorial category already exists.
 * Call it from the doc Nitro plugin when `DOC_SEED_TUTORIAL=true`.
 */
export async function seedMarkdownTutorial(): Promise<void> {
  const existing = await db
    .select({ id: docCategories.id })
    .from(docCategories)
    .where(eq(docCategories.slug, CATEGORY.slug))
    .limit(1)
  if (existing.length > 0) {
    console.log('[doc] markdown tutorial already seeded, skip.')
    return
  }

  const [cat] = await db.insert(docCategories)
    .values(CATEGORY)
    .returning({ id: docCategories.id })
  if (!cat) return

  for (const [docIdx, lesson] of LESSONS.entries()) {
    const [doc] = await db.insert(docDocs)
      .values({
        title: lesson.title,
        slug: lesson.slug,
        excerpt: lesson.excerpt,
        icon: 'i-lucide-book-open',
        categoryId: cat.id,
        sortOrder: (docIdx + 1) * 10,
        isActive: true,
        status: 'published',
        publishedAt: new Date()
      })
      .returning({ id: docDocs.id })
    if (!doc) continue

    for (const [secIdx, sec] of lesson.sections.entries()) {
      await db.insert(docSections).values({
        docId: doc.id,
        title: sec.title,
        content: markdownToTiptap(sec.content),
        sortOrder: (secIdx + 1) * 10,
        isActive: true
      })
    }
  }

  console.log('[doc] markdown tutorial seeded (%d lessons)', LESSONS.length)
}