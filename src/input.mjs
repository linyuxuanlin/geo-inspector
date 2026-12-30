// Keep fragments and plain text auditable. Reject NUL anywhere and inputs
// consisting solely of whitespace and dangling opening delimiters.
export const htmlContent = /^(?![\s\S]*\u0000)[\s\S]*[^\s<]/;

// In Unicode mode a valid surrogate pair matches as one code point.
// URL() would silently replace a lone surrogate with U+FFFD.
export const loneSurrogate = /[\uD800-\uDFFF]/u;
