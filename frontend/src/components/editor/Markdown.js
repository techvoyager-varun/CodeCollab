'use client';
import MarkdownRenderer from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useToast } from '@/contexts/ToastContext';

function CodeBlock({ children }) {
  const toast = useToast();
  async function copy(event) {
    const code = event.currentTarget.nextElementSibling.textContent;
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Code copied');
    } catch { toast.error('Could not copy. Select the code and copy it manually.'); }
  }
  return <div>
    <button className="text-xs text-brand-accent" onClick={copy}>Copy code</button>
    <pre>{children}</pre>
  </div>;
}

// Avoid loading tracking images or interpreting embedded HTML from shared files or AI replies.
const components = {
  img: ({ alt }) => <span>[{alt || 'Image'}]</span>,
  a: ({ href, children }) => /^https?:\/\//i.test(href)
    ? <a target="_blank" rel="noopener noreferrer" href={href}>{children}</a> : <span>{children}</span>,
  pre: CodeBlock,
};
export default function Markdown({ text }) {
  return <div className="markdown">
    <MarkdownRenderer remarkPlugins={[remarkGfm]} skipHtml components={components}>{text}</MarkdownRenderer>
  </div>;
}
