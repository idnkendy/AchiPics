/**
 * Prompt Sanitizer (`sanitizePromptText`).
 * Replaces sensitive cultural/symbolic phrases (e.g. chữ vạn, chữ thọ, swastika, wan, shou)
 * with safe architectural motif descriptions before dispatching to upstream AI providers.
 */

interface SanitizeRule {
  pattern: RegExp;
  replacement: string;
}

const SANITIZE_RULES: SanitizeRule[] = [
  {
    pattern: /chữ\s*vạn/gi,
    replacement: 'họa tiết kỷ hà đối xứng cổ điển Á Đông',
  },
  {
    pattern: /chữ\s*thọ/gi,
    replacement: 'hoa văn tròn cách điệu truyền thống Á Đông',
  },
  {
    pattern: /\bswastika\b/gi,
    replacement: 'traditional geometric lattice motif',
  },
  {
    pattern: /\bmanji\b/gi,
    replacement: 'classical symmetrical fretwork pattern',
  },
  {
    pattern: /\bwan\s*(pattern|motif|symbol|character)?\b/gi,
    replacement: 'traditional geometric fretwork motif',
  },
  {
    pattern: /\bshou\s*(pattern|motif|symbol|character)?\b/gi,
    replacement: 'classical circular ornamental motif',
  },
  {
    pattern: /卐|卍/g,
    replacement: 'họa tiết kỷ hà đối xứng truyền thống',
  },
];

export function sanitizePromptText(rawPrompt: string): string {
  if (!rawPrompt || typeof rawPrompt !== 'string') return '';

  let sanitized = rawPrompt.trim();
  for (const rule of SANITIZE_RULES) {
    sanitized = sanitized.replace(rule.pattern, rule.replacement);
  }

  return sanitized.replace(/\s{2,}/g, ' ').trim();
}
