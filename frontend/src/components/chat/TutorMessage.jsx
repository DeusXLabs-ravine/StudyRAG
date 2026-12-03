import { useState, useCallback, lazy, Suspense } from 'react';
import { ChevronRight, ChevronDown, Globe, ExternalLink, Copy, Check } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import { segmentMarkdown } from '../../services/tutorUtils';
import SageMark from '../ui/SageMark';

// Lazy-load heavy components
const MermaidDiagram = lazy(() => import('../learn/MermaidDiagram'));
const InlineQuizBlock = lazy(() => import('./InlineQuizBlock'));
const SpeedRoundBlock = lazy(() => import('./SpeedRoundBlock'));
const FillBlankBlock = lazy(() => import('./FillBlankBlock'));
const MatchingGameBlock = lazy(() => import('./MatchingGameBlock'));
const RunnableCodeBlock = lazy(() => import('./RunnableCodeBlock'));
const InlineChart = lazy(() => import('./InlineChart'));
const CalculatorWidget = lazy(() => import('./CalculatorWidget'));
const SimulationBlock = lazy(() => import('./SimulationBlock'));

function CopyButton({ text }) {
    const [copied, setCopied] = useState(false);
    const handleCopy = () => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };
    return (
        <button onClick={handleCopy} className="block p-0.5 text-gray-400 transition-colors hover:text-ink" title="Copy" aria-label="Copy message">
            {copied ? <Check className="h-3.5 w-3.5 text-sky-600" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
    );
}

// Enhanced markdown components
function useMarkdownComponents(isCompact) {
    return useCallback(() => ({
        code({ inline, className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '');
            const lang = match ? match[1] : '';
            const codeStr = String(children).replace(/\n$/, '');

            if (inline || (!lang && codeStr.split('\n').length <= 1)) {
                return (
                    <code className="rounded-[5px] bg-gray-100 px-1.5 py-0.5 font-mono text-[0.85em]" {...props}>
                        {children}
                    </code>
                );
            }

            if (lang === 'mermaid') {
                return (
                    <Suspense fallback={<div className="p-3 bg-gray-50 rounded-lg text-xs text-gray-400">Loading diagram...</div>}>
                        <div className="my-2">
                            <MermaidDiagram code={codeStr} />
                        </div>
                    </Suspense>
                );
            }

            if (lang === 'latex' || lang === 'tex') {
                return (
                    <div className="my-3 p-4 bg-gray-50 rounded-xl border border-gray-200 text-center overflow-x-auto">
                        <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                            {`$$${codeStr}$$`}
                        </ReactMarkdown>
                    </div>
                );
            }

            const runnable = ['python', 'py', 'javascript', 'js', 'typescript', 'ts'].includes(lang?.toLowerCase());
            return (
                <Suspense fallback={<div className="rounded-lg bg-ink p-3 text-xs text-gray-400">Loading code...</div>}>
                    <RunnableCodeBlock code={codeStr} language={lang || 'text'} runnable={runnable} />
                </Suspense>
            );
        },
        table({ children }) {
            return (
                <div className="my-3 overflow-x-auto rounded-xl border border-line">
                    <table className="min-w-full divide-y divide-gray-200 text-sm">{children}</table>
                </div>
            );
        },
        thead({ children }) { return <thead className="bg-gray-50">{children}</thead>; },
        th({ children }) {
            return <th className="border-b border-line px-3 py-2 text-left text-xs font-semibold text-gray-700">{children}</th>;
        },
        td({ children }) { return <td className="border-t border-gray-100 px-3 py-2 text-[13px] text-gray-700">{children}</td>; },
        tr({ children, ...props }) { return <tr {...props}>{children}</tr>; },
        blockquote({ children }) {
            return (
                <blockquote className="my-3 rounded-[10px] bg-gray-50 px-3.5 py-2.5 text-gray-700">
                    {children}
                </blockquote>
            );
        },
        hr() {
            return <hr className="my-4 border-0 h-px bg-gray-200" />;
        },
        img({ src, alt }) {
            return (
                <img src={src} alt={alt || ''} className="my-2 max-w-full rounded-xl border border-line" loading="lazy" />
            );
        },
        input({ type, checked, ...props }) {
            if (type === 'checkbox') {
                return (
                    <input type="checkbox" checked={checked} readOnly className="mt-1 rounded border-gray-300 text-primary accent-primary" {...props} />
                );
            }
            return <input type={type} {...props} />;
        },
        a({ href, children }) {
            return (
                <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-sky-600 underline underline-offset-2 hover:text-sky-700">
                    {children}
                </a>
            );
        },
        p({ children }) {
            return <p className={`${isCompact ? 'mb-2' : 'mb-4'} last:mb-0 leading-relaxed`}>{children}</p>;
        },
        ul({ children }) {
            return <ul className={`list-disc list-outside ml-6 ${isCompact ? 'mb-2' : 'mb-4'} space-y-1`}>{children}</ul>;
        },
        ol({ children }) {
            return <ol className={`list-decimal list-outside ml-6 ${isCompact ? 'mb-2' : 'mb-4'} space-y-1`}>{children}</ol>;
        },
        li({ children, className, ...props }) {
            const isTask = className === 'task-list-item';
            return (
                <li className={`pl-1 ${isTask ? 'list-none flex items-start gap-2' : ''}`} {...props}>
                    {children}
                </li>
            );
        },
    }), [isCompact]);
}

function BlockFallback({ label }) {
    return <div className="shimmer rounded-xl bg-gray-50 p-4 text-xs">{label}</div>;
}

const lazyBlock = (label, node) => <Suspense fallback={<BlockFallback label={label} />}>{node}</Suspense>;

function CanvasBlockRenderer({ block, onAction }) {
    if (!block || !block.type) return null;
    const complete = (result) => onAction?.({ type: 'game_complete', ...result });
    switch (block.type) {
        case 'quiz':
            return lazyBlock('Loading quiz…', <InlineQuizBlock block={block} onComplete={complete} />);
        case 'speed_round':
            return lazyBlock('Loading speed round…', <SpeedRoundBlock block={block} onComplete={complete} />);
        case 'fill_blank':
            return lazyBlock('Loading fill in the blank…', <FillBlankBlock block={block} onComplete={complete} />);
        case 'matching':
            return lazyBlock('Loading matching game…', <MatchingGameBlock block={block} onComplete={complete} />);
        case 'graph':
            return lazyBlock('Loading chart…', <InlineChart block={block} />);
        case 'calculator':
            return lazyBlock('Loading calculator…', <CalculatorWidget />);
        case 'code':
            return lazyBlock('Loading code…', <RunnableCodeBlock code={block.code} language={block.language} runnable={block.runnable !== false} />);
        case 'simulation':
            return lazyBlock('Loading simulation…', <SimulationBlock block={block} onComplete={complete} />);
        case 'xp_summary':
            return (
                <div className="pop flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-[14px] bg-sky-50 px-4 py-3">
                    <span className="font-display font-wide text-2xl font-extrabold tabular-nums text-sky-800">+{block.earned} XP</span>
                    <span className="text-xs text-gray-500">{block.total} XP total</span>
                    {block.streak > 0 && <span className="ml-auto text-xs font-semibold text-gray-700">{block.streak} day streak</span>}
                </div>
            );
        default:
            return null;
    }
}

function ReasoningPanel({ reasoning }) {
    const [open, setOpen] = useState(false);
    if (!reasoning) return null;
    return (
        <div>
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex h-7 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-500 hover:text-ink">
                How Sage found this
                <ChevronDown className={`h-3 w-3 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <pre className="rise mt-1.5 max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-[10px] bg-gray-50 p-3 font-mono text-[11px] leading-relaxed text-gray-500">
                    {reasoning}
                </pre>
            )}
        </div>
    );
}

const SEGMENT_ACTIONS = {
    quiz: { type: 'quiz_request', label: 'Start a quick quiz' },
    game: { type: 'game_request', label: 'Try the exercise' },
    diagram: { type: 'diagram_request', label: 'Draw this as a diagram' },
};

export default function TutorMessage({ msg, onAction, isCompact }) {
    const isStudent = msg.role === 'student';
    const getComponents = useMarkdownComponents(isCompact);
    const size = isCompact ? 'text-[13px]' : 'text-sm';

    if (isStudent) {
        return (
            <div className="flex justify-end">
                <div className={`student-bubble-markdown max-w-[80%] rounded-[16px_16px_4px_16px] bg-gray-100 px-3.5 py-2.5 leading-normal ${size}`}>
                    <ReactMarkdown
                            remarkPlugins={[remarkMath, remarkGfm]}
                            rehypePlugins={[rehypeKatex]}
                            components={{
                                p({ children }) { return <p className="mb-1 last:mb-0">{children}</p>; },
                                code({ inline, className, children, ...props }) {
                                    if (inline || !className) {
                                        return <code className="px-1 py-0.5 rounded bg-white text-[0.9em] font-mono" {...props}>{children}</code>;
                                    }
                                    return <code className="block p-2 my-1 rounded-lg bg-white text-[0.85em] font-mono overflow-x-auto whitespace-pre" {...props}>{children}</code>;
                                },
                                a({ href, children }) { return <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">{children}</a>; },
                                ul({ children }) { return <ul className="list-disc list-inside my-1 space-y-0.5">{children}</ul>; },
                                ol({ children }) { return <ol className="list-decimal list-inside my-1 space-y-0.5">{children}</ol>; },
                                blockquote({ children }) { return <blockquote className="pl-3 text-gray-500 my-1 opacity-90">{children}</blockquote>; },
                                table({ children }) { return <div className="overflow-x-auto my-1"><table className="min-w-full text-xs border-collapse">{children}</table></div>; },
                                th({ children }) { return <th className="px-2 py-1 text-left border-b border-gray-300 font-semibold">{children}</th>; },
                                td({ children }) { return <td className="px-2 py-1 border-b border-gray-200">{children}</td>; },
                            }}
                        >
                            {msg.text}
                        </ReactMarkdown>
                </div>
            </div>
        );
    }

    // While streaming, render as a single segment to avoid partial-markdown parse artifacts
    const segments = msg._streaming
        ? [{ id: 'stream', type: 'text', content: msg.text, title: null }]
        : segmentMarkdown(msg.text);
    const blocks = msg.blocks || [];

    return (
        <div className="group flex gap-3">
            <span title="Sage" className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-ink text-white">
                <SageMark size={15} />
            </span>
            <div className={`flex min-w-0 flex-1 flex-col gap-2.5 leading-relaxed text-gray-800 ${size}`}>
                <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-ink">Sage</span>
                    {msg.timestamp && (
                        <span className="text-[11px] text-gray-400">
                            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                    )}
                    {!msg._streaming && msg.text && (
                        <span className="opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                            <CopyButton text={msg.text} />
                        </span>
                    )}
                </div>

                {segments.map((segment) => {
                    const action = SEGMENT_ACTIONS[segment.type];
                    return (
                        <div key={segment.id} className="min-w-0">
                            {segment.title && (
                                <h3 className="mb-1.5 mt-1 text-sm font-semibold text-ink">
                                    <ReactMarkdown components={{ p: ({ children }) => <>{children}</> }}>{segment.title}</ReactMarkdown>
                                </h3>
                            )}
                            <div className="min-w-0 [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mb-1.5 [&_h3]:font-semibold [&_strong]:font-semibold [&_strong]:text-ink">
                                <ReactMarkdown remarkPlugins={[remarkMath, remarkGfm]} rehypePlugins={[rehypeKatex]} components={getComponents()}>
                                    {segment.content}
                                </ReactMarkdown>
                            </div>
                            {action && (
                                <button
                                    type="button"
                                    onClick={() => onAction?.({ type: action.type, title: segment.title })}
                                    className="mt-2 flex h-9 items-center gap-2 rounded-full border border-gray-200 bg-white pl-4 pr-3 text-[13px] font-semibold text-ink transition-colors hover:border-sky-300 hover:text-sky-700"
                                >
                                    {action.label}
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                    );
                })}

                {blocks.map((block, idx) => (
                    <div key={`block-${block.type}-${idx}`} className="rise">
                        <CanvasBlockRenderer block={block} onAction={onAction} />
                    </div>
                ))}

                {msg.reasoning && <ReasoningPanel reasoning={msg.reasoning} />}

                {msg.webSources?.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-500">
                            <Globe className="h-3.5 w-3.5" />From the web
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                            {msg.webSources.map((src, i) => (
                                <a key={i} href={src.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-xs text-gray-700 hover:border-sky-300">
                                    <span className="max-w-[200px] truncate">{src.title || src.url}</span>
                                    <ExternalLink className="h-3 w-3 flex-none" />
                                </a>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
