import { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import { Target, ArrowRight } from 'lucide-react';
import remarkMath from 'remark-math';
import remarkGfm from 'remark-gfm';
import rehypeKatex from 'rehype-katex';
import { Spinner } from '../ui/kit';
import TTSButton from '../common/TTSButton';
import DiagramViewer from './DiagramViewer';
import GeneratedDiagramCard from './GeneratedDiagramCard';
import MedicalResourcesPanel from './MedicalResourcesPanel';
import useSettingsStore from '../../store/settingsStore';
import { resolveThemeVars, getBoardType, parseThemeSetting } from '../../lib/boardThemes';

export default function LessonViewer({ module, onStartQuiz, regeneratingQuestions, diagrams = [], teachingLevel, generatedDiagrams = [], onGenerateDiagram, generatingDiagram, medicalResources = [], displayNumber = null, nextTitle = null }) {
  const settings = useSettingsStore(state => state.settings);

  const { themeVars, boardType } = useMemo(() => {
    const cfg = parseThemeSetting(settings.board_theme);
    return {
      themeVars: resolveThemeVars(cfg),
      boardType: getBoardType(cfg),
    };
  }, [settings.board_theme]);

  const isNotebook = boardType === 'notebook';
  const isWhiteboard = boardType === 'whiteboard';

  if (!module) return null;

  const visibleVisuals = generatedDiagrams.filter((d) => d.status !== 'failed');

  return (
    <div className="rise flex flex-col gap-7">
      {(module.contentStatus === 'pending' || module.contentStatus === 'writing') && (
        <div className="flex items-center gap-2.5 rounded-xl bg-sky-50 px-3.5 py-2.5 text-[13px] text-sky-800">
          <Spinner className="flex-none" />
          <span><b>Writing this lesson now.</b> Here is what it will cover; the full lesson replaces this shortly.</span>
        </div>
      )}

      {/* Learning Board */}
      <div className="lesson-board relative" style={themeVars}>
        <div className="board-texture" />

        {/* Notebook decorations (hidden by CSS var for non-notebook) */}
        <div className="board-notebook-lines" />
        <div className="board-margin-line" />

        {/* Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-4 mb-10 border-b pb-6"
          style={{ borderColor: 'var(--header-border-color)' }}
        >
          <div className="board-text flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 md:gap-3 mb-2">
              <span
                className="px-3 py-1 text-[11px] md:text-xs font-bold rounded-sm "
                style={{
                  background: 'var(--label-bg)',
                  color: 'var(--label-color)',
                  border: 'var(--label-border)',
                }}
              >
                {/* displayNumber is the module's position among real lessons,
                    computed by the caller. Deriving it from orderIndex here
                    would be wrong: courses with an orientation module reserve
                    index 0 for it, while older courses start their first real
                    lesson at 0. */}
                {module.isIntro ? 'Start here' : `Module ${displayNumber ?? (module.orderIndex + 1)}`}
              </span>
              {module.topic && (
                <span
                  className="px-3 py-1 text-[11px] md:text-xs font-semibold rounded-sm text-nowrap"
                  style={{
                    background: 'var(--label-bg)',
                    color: 'var(--label-color)',
                    border: 'var(--label-border)',
                    opacity: 0.7,
                  }}
                >
                  {module.topic}
                </span>
              )}
            </div>
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold tracking-tight leading-tight">{module.title}</h2>
          </div>
          <div className="w-full md:w-auto flex items-center justify-end gap-3">
            <TTSButton text={module.content} variant={isWhiteboard || isNotebook ? 'default' : 'chalk'} />
          </div>
        </div>

        <div className="board-text board-writing">
          {/* Learning Objectives */}
          {module.objectives?.length > 0 && (
            <div className="mb-8 md:mb-12 opacity-80">
              <div className="flex items-center gap-3 mb-4 md:mb-6">
                <Target className="h-5 w-5 md:h-6 md:w-6" style={{ color: 'var(--text-color)' }} />
                <h3 className="text-lg md:text-xl font-bold m-0 border-none">Today's Objectives:</h3>
              </div>
              <ul className="list-none grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 p-0">
                {module.objectives.map((obj, i) => (
                  <li key={i} className="flex items-start gap-3 text-base md:text-lg leading-snug">
                    <span className="opacity-50">#</span> {obj}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Lesson Content */}
          <div className="max-w-none mb-12">
            <ReactMarkdown
              remarkPlugins={[remarkMath, remarkGfm]}
              rehypePlugins={[rehypeKatex]}
              components={{
                p: ({ children }) => <p className="mb-6 text-base md:text-lg leading-relaxed">{children}</p>,
                h1: ({ children }) => <h1 className="text-2xl md:text-3xl font-bold mt-12 mb-6">{children}</h1>,
                h2: ({ children }) => <h2 className="text-xl md:text-2xl font-bold mt-12 mb-6">{children}</h2>,
                h3: ({ children }) => <h3 className="text-lg md:text-xl font-semibold mt-8 mb-4">{children}</h3>,
                h4: ({ children }) => <h4 className="text-base md:text-lg font-semibold mt-6 mb-3">{children}</h4>,
                ul: ({ children }) => <ul className="my-4 space-y-2 pl-1">{children}</ul>,
                ol: ({ children }) => <ol className="my-4 space-y-2 pl-1 list-decimal list-inside">{children}</ol>,
                li: ({ children }) => <li className="mb-2 list-['-'] ml-4 pl-2 text-base md:text-lg leading-relaxed">{children}</li>,
                strong: ({ children }) => <strong className="font-bold">{children}</strong>,
                em: ({ children }) => <em className="italic">{children}</em>,
                a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 opacity-80 hover:opacity-100 transition-opacity">{children}</a>,
                blockquote: ({ children }) => (
                  <blockquote className="my-6 pl-5 border-l-4 opacity-80 italic" style={{ borderColor: 'var(--text-color, #666)' }}>
                    {children}
                  </blockquote>
                ),
                hr: () => <hr className="my-8 opacity-20" style={{ borderColor: 'var(--text-color, #666)' }} />,
                code: ({ inline, className, children, ...props }) => {
                  if (inline || !className) {
                    return <code className="px-1.5 py-0.5 rounded text-[0.9em] font-mono" style={{ background: 'var(--label-bg, rgba(0,0,0,0.1))' }} {...props}>{children}</code>;
                  }
                  return (
                    <code className="block p-4 my-4 rounded-xl text-sm font-mono overflow-x-auto whitespace-pre leading-relaxed" style={{ background: 'var(--label-bg, rgba(0,0,0,0.15))' }} {...props}>
                      {children}
                    </code>
                  );
                },
                pre: ({ children }) => <pre className="my-4 overflow-x-auto">{children}</pre>,
                table: ({ children }) => (
                  <div className="my-6 overflow-x-auto rounded-xl" style={{ border: '1px solid var(--header-border-color, rgba(255,255,255,0.15))' }}>
                    <table className="min-w-full border-collapse text-sm md:text-base">{children}</table>
                  </div>
                ),
                thead: ({ children }) => <thead style={{ background: 'var(--label-bg, rgba(0,0,0,0.1))' }}>{children}</thead>,
                tbody: ({ children }) => <tbody>{children}</tbody>,
                tr: ({ children }) => <tr style={{ borderBottom: '1px solid var(--header-border-color, rgba(255,255,255,0.1))' }}>{children}</tr>,
                th: ({ children }) => <th className="px-4 py-3 text-left font-bold text-sm ">{children}</th>,
                td: ({ children }) => <td className="px-4 py-3">{children}</td>,
                img: ({ src, alt }) => (
                  <span className="block my-6">
                    <img src={src} alt={alt || ''} className="max-w-full rounded-xl mx-auto" style={{ maxHeight: '400px' }} />
                    {alt && <span className="block text-center text-sm opacity-60 mt-2">{alt}</span>}
                  </span>
                ),
              }}
            >
              {module.content}
            </ReactMarkdown>
          </div>
        </div>

        {/* Board Tray */}
        <div className="board-tray">
          {isWhiteboard ? (
            <>
              <div className="board-marker" style={{ background: 'var(--tray-item-1-bg)' }} />
              <div className="board-marker" style={{ background: 'var(--tray-item-2-bg)' }} />
              <div className="board-eraser" />
            </>
          ) : (
            <>
              <div className="board-tray-item" style={{ background: 'var(--tray-item-1-bg)' }} />
              <div className="board-tray-item" style={{ background: 'var(--tray-item-2-bg)', transform: 'rotate(5deg)' }} />
              <div className="board-eraser" />
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-tile px-4 py-3.5">
        <div className="min-w-0">
          <div className="text-sm font-semibold">Check your understanding</div>
          <div className="mt-0.5 text-xs text-gray-500">{nextTitle ? `Passing unlocks ${nextTitle}` : 'Last check for this document'}</div>
        </div>
        <button type="button" onClick={onStartQuiz} disabled={regeneratingQuestions} className="btn btn-primary">
          {regeneratingQuestions ? <><Spinner />Preparing new questions…</> : <>Start check<ArrowRight className="h-3.5 w-3.5" /></>}
        </button>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] items-start gap-2.5">
        {module.takeaways?.length > 0 && (
          <div className="card flex flex-col gap-2.5 p-4">
            <h3 className="text-sm font-semibold">Key takeaways</h3>
            {module.takeaways.map((t, i) => (
              <div key={i} className="flex gap-2.5 text-[13px] leading-normal text-gray-700">
                <span className="mt-2 h-[5px] w-[5px] flex-none rounded-full bg-sky-500" />
                {t}
              </div>
            ))}
          </div>
        )}

        <div className="card flex flex-col gap-2.5 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Visuals</h3>
            {onGenerateDiagram && (
              <button type="button" onClick={() => onGenerateDiagram(module.topic || module.title)} disabled={generatingDiagram} className="btn btn-outline btn-sm">
                {generatingDiagram ? <><Spinner />Drawing…</> : visibleVisuals.length ? 'Another one' : 'Generate visual'}
              </button>
            )}
          </div>
          {visibleVisuals.length === 0 && (
            <p className="text-[13px] leading-normal text-gray-500">No diagrams yet. Generate one to see how the ideas in this module connect.</p>
          )}
        </div>
      </div>

      {visibleVisuals.map((d) => <GeneratedDiagramCard key={d.id} diagram={d} />)}

      {/* Visual Diagrams (extracted from document) */}
      {diagrams.length > 0 && (
        <div className="space-y-4">
          <div className="px-1">
            <h3 className="text-sm font-semibold">Diagrams from your document</h3>
            <p className="mt-0.5 text-xs text-gray-500">Redrawn to suit your level</p>
          </div>
          <div className="space-y-4">
            {diagrams.map(d => (
              <DiagramViewer key={d.id} diagram={d} teachingLevel={teachingLevel || 'intermediate'} />
            ))}
          </div>
        </div>
      )}

      {/* Medical References (auto-populated for medical content) */}
      <MedicalResourcesPanel resources={medicalResources} />
    </div>
  );
}
