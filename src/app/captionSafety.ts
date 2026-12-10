/**
 * src/app/captionSafety.ts
 *
 * 字幕安全：字幕永远按纯文本处理。
 *  - 组件只把结果作为 React 文本子节点渲染（天然转义，不使用
 *    dangerouslySetInnerHTML / <track> / 任何脚本加载）；
 *  - 本函数再做一层防御性清洗：去除类 HTML 标签与控制字符、
 *    中和 javascript:/data: 协议伪影，保证字幕“不能执行内容”；
 *  - 字幕不携带任何 URL 加载逻辑，播放期间除媒体与许可 API 外
 *    不发出任何与字幕相关的请求。
 */

/** 把字幕文本清洗为可安全显示的纯文本。 */
export function toPlainCaption(input: string | null | undefined): string {
  if (input == null) return '';
  return String(input)
    // 去掉所有类 HTML/XML 标签（含 <script>、<img onerror=…> 等）。
    .replace(/<\/?[a-zA-Z!/][^>]*>/g, '')
    // 去掉残留的尖括号。
    .replace(/[<>]/g, '')
    // 去掉 NUL 等控制字符（保留制表 \t 与换行 \n）。
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    // 中和协议伪影（纯文本渲染下本就不可执行，这里双保险）。
    .replace(/(javascript|data|vbscript)\s*:/gi, '$1：')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 供核对脚本使用：文本中是否仍含可被解释为标记/脚本的片段。 */
export function containsExecutableMarkup(input: string): boolean {
  return /<\s*(script|img|iframe|svg|object|embed|a\b)|on\w+\s*=|javascript\s*:/i.test(
    String(input ?? ''),
  );
}
