'use client';
import { useState } from 'react';
import { ArrowRight, Check, MessageSquare, RotateCcw, Users } from 'lucide-react';

function Cursor({ name, color }) {
  return (
    <span aria-hidden="true" style={{ color }} className="relative border-l-2">
      <span className="absolute -left-0.5 bottom-full px-1.5 py-0.5 text-[10px] leading-3 font-bold text-black"
        style={{ backgroundColor: color }}>
        {name}
      </span>
    </span>
  );
}

export default function EditorPreview() {
  const [fixed, setFixed] = useState(false);
  const lines = [
    <span key="signature"><b>function</b> <i>average</i>(nums) {'{'}<Cursor name="You" color="#f0bd58" /></span>,
    fixed && <span key="guard">  <b>if</b> (!nums.length) <b>return</b> <em>0</em></span>,
    <span key="sum">  <b>let</b> sum = <em>0</em></span>,
    <span key="loop">  <b>for</b> (<b>const</b> n <b>of</b> nums) {'{'}</span>,
    '    sum += n',
    '  }',
    <span key="return">  <b>return</b> sum / <span className="bg-[#5eb8bd]/20">nums.length</span><Cursor name="Maya" color="#78d6d2" /></span>,
    '}',
  ];

  return (
    <figure aria-label="Interactive code review example"
      className="relative min-w-0 border border-[#49443c] bg-[#171716] text-[#ebe5d9] shadow-[0_18px_60px_rgba(0,0,0,0.2)]">
      <figcaption className="flex items-center justify-between gap-3 border-b border-[#373532] bg-[#211f1d] px-4 py-3 font-mono text-xs">
        <span className="flex items-center gap-2">
          <span className="bg-[#f0bd58] p-0.5 text-[10px] leading-3 font-bold text-black">JS</span>
          stats.js
        </span>
        <span className="flex items-center gap-2 text-[#c2bbaf]"><Users size={14} /> Pairing demo</span>
      </figcaption>
      <div className="py-5 font-mono text-[clamp(10px,3.1vw,14px)] leading-[1.95] sm:py-7 sm:text-[15px] [&_b]:font-normal [&_b]:text-[#d8aff4] [&_i]:text-[#f5cc71] [&_i]:not-italic [&_em]:text-[#86d9d6] [&_em]:not-italic">
        {lines.map((line, i) => (
          <div key={i} className={`flex whitespace-pre ${i === 1 && fixed ? 'bg-[#7ec48b]/15' : ''}`}>
            <span aria-hidden="true" className="mr-4 w-7 shrink-0 text-right text-[#8d897f] select-none sm:mr-6 sm:w-10">{i + 1}</span>
            <span>{line || ' '}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#373532] bg-[#211f1d] p-4 sm:px-6">
        <div aria-live="polite">
          <div className="mb-1.5 flex items-center gap-2 font-mono text-xs text-[#78d6d2]">
            {fixed ? <Check size={14} /> : <MessageSquare size={14} />}
            {fixed ? 'Resolved' : 'Maya · Line 7'}
          </div>
          <p className="text-sm">{fixed ? 'Empty lists now return zero.' : 'What if the list is empty?'}</p>
        </div>
        <button onClick={() => setFixed(!fixed)}
          className="flex items-center gap-2 border border-[#625338] px-3 py-2 text-xs font-semibold text-[#f0bd58] hover:bg-white/5">
          {fixed ? <>Reset demo <RotateCcw size={13} /></> : <>Show fix <ArrowRight size={13} /></>}
        </button>
      </div>
    </figure>
  );
}
