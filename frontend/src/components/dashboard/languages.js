export const languages = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  go: 'Go',
  rust: 'Rust',
  ruby: 'Ruby',
  php: 'PHP',
  swift: 'Swift',
  dart: 'Dart',
  shell: 'Shell',
  html: 'HTML',
  css: 'CSS',
  sql: 'SQL',
  markdown: 'Markdown',
  plaintext: 'Plain text',
};

export function languageName(value) {
  return Object.hasOwn(languages, value) ? languages[value] : value;
}
