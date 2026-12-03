import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  MessageCircle,
  ClipboardCheck,
  Layers,
  Search,
  Shield,
  Zap,
  ArrowRight,
  Database,
  X,
  FileText,
  Brain,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import PublicShell from '../components/layout/PublicShell';
import FeatureLiveDemo from '../components/features/FeatureLiveDemo';
import SEO from '../components/common/SEO';

const MotionDiv = motion.div;

const featureGroups = [
  {
    title: 'Core learning modes',
    description: 'Four ways to work with your material. Open any of them for a live demo.',
    demo: true,
    items: [
      { icon: BookOpen, title: 'Learn Mode', text: 'Step-by-step learning modules auto-generated from your documents with periodic comprehension checks.' },
      { icon: MessageCircle, title: 'Chat Mode', text: 'Natural language interface with your personal knowledge base. Get answers with direct source citations.' },
      { icon: ClipboardCheck, title: 'Quiz Mode', text: 'Verify mastery with dynamically generated assessments that adapt to your knowledge gaps.' },
      { icon: Layers, title: 'Flashcards', text: 'AI-distilled study deck for quick review, powered by active recall and spaced repetition.' },
    ],
  },
  {
    title: 'The engine underneath',
    description: 'Built for context, retrieval and verification.',
    items: [
      { icon: Database, title: 'Knowledge Workspace', text: 'Keep class notes, PDFs, and reading material in one study workspace built around your own source material.' },
      { icon: Search, title: 'Contextual Retrieval', text: 'Relevant paragraphs are retrieved before the AI responds so answers stay closer to the document context.' },
      { icon: Shield, title: 'Source Awareness', text: 'Grounded answers point back to supporting material, making it easier to verify what the model is using.' },
      { icon: Zap, title: 'Advanced AI Reasoning', text: 'Reasoning-focused models support explanation, summarization, and study guidance across complex subjects.' },
    ],
  },
];

const workflowCards = [
  {
    icon: FileText,
    title: 'Exam revision from your own material',
    text: 'Bring in lecture notes, readings, and study guides, then revise from the same material your course actually uses.',
  },
  {
    icon: Brain,
    title: 'Research-heavy learning and clarification',
    text: 'Move through dense papers and long PDFs faster by asking focused questions with the source context already attached.',
  },
  {
    icon: ClipboardCheck,
    title: 'From explanation to self-testing',
    text: 'Understand a topic, quiz yourself on it, and reinforce it with flashcards without switching to a different platform.',
  },
];

const featureSchema = [
  {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'StudyRAG Features',
    url: 'https://studyrag.co/features',
    description: 'Overview of StudyRAG study features including grounded chat, learning modules, quizzes, flashcards, and contextual retrieval.',
  },
  {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: featureGroups.flatMap((group) => group.items).map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.title,
      description: item.text,
    })),
  },
];

export default function Features() {
  const [activePreview, setActivePreview] = useState(null);

  return (
    <PublicShell>
      <SEO
        title="AI Study Features for Notes, PDFs, Quizzes, and Flashcards"
        description="Explore StudyRAG's AI study features: grounded chat with citations, guided learning modules, quizzes, flashcards, and contextual retrieval for notes and PDFs."
        canonical="/features"
        keywords={[
          'ai study features',
          'study with pdf ai',
          'chat with citations',
          'quiz generator from notes',
          'flashcards from pdf',
          'rag study app',
        ]}
        schema={featureSchema}
      />

      <section className="stagger flex flex-col gap-2.5">
        <h1 className="title-xl max-w-[720px] text-[clamp(32px,3.8vw,44px)] [text-wrap:balance]">
          Everything you need to study from your own documents.
        </h1>
        <p className="max-w-[520px] text-sm leading-[1.55] text-gray-500">
          Grounded chat, guided lessons, practice quizzes and flashcards, working from your notes, PDFs, slides and readings in one place.
        </p>
      </section>

      {featureGroups.map((group) => (
        <section key={group.title} className="flex flex-col gap-3.5">
          <div>
            <h2 className="font-wide text-2xl">{group.title}</h2>
            <p className="mt-1 text-sm text-gray-500">{group.description}</p>
          </div>
          <div className="stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
            {group.items.map((item, i) => {
              const body = (
                <>
                  <span className="flex items-center justify-between">
                    <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-white text-sky-700">
                      <item.icon className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold tabular-nums text-sky-700">{String(i + 1).padStart(2, '0')}</span>
                  </span>
                  <span className="mt-1 text-[15px] font-semibold">{item.title}</span>
                  <span className="text-[13px] leading-normal text-gray-500 [text-wrap:pretty]">{item.text}</span>
                  {group.demo && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                      Try it
                      <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                  )}
                </>
              );
              return group.demo ? (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => setActivePreview(item.title)}
                  className="group flex flex-col gap-1.5 rounded-2xl bg-tile p-4 text-left transition-[background-color,scale] duration-150 hover:bg-[#EBEFF4] active:scale-[0.98]"
                >
                  {body}
                </button>
              ) : (
                <div key={item.title} className="flex flex-col gap-1.5 rounded-2xl border border-line p-4">
                  {body}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <section className="flex flex-col gap-3.5 border-t border-gray-100 pt-8">
        <h2 className="font-wide text-2xl">Built around real study workflows</h2>
        <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
          {workflowCards.map((item) => (
            <div key={item.title}>
              <div className="text-sm font-semibold">{item.title}</div>
              <p className="mt-1 text-[13px] leading-normal text-gray-500">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-5 rounded-[20px] bg-ink p-7 text-white">
        <div>
          <h2 className="font-wide text-[26px]">Start with your own material.</h2>
          <p className="mt-1.5 text-sm text-[#A9B3C4]">Free to start. No card needed.</p>
        </div>
        <div className="flex gap-1.5">
          <Link to="/documents" className="btn btn-lg bg-white text-ink hover:bg-gray-100 hover:text-ink">Get started</Link>
          <Link to="/pricing" className="btn btn-lg bg-white/10 text-white hover:bg-white/15 hover:text-white">See pricing</Link>
        </div>
      </section>

      <AnimatePresence>
        {activePreview && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
            <MotionDiv
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setActivePreview(null)}
              className="absolute inset-0 bg-ink/60"
            />
            <MotionDiv
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[20px] bg-white shadow-[0_16px_40px_rgba(11,18,32,0.14)]"
            >
              <button
                type="button"
                onClick={() => setActivePreview(null)}
                aria-label="Close demo"
                className="btn btn-soft btn-icon absolute right-5 top-5 z-[120]"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex-1 overflow-y-auto overflow-x-hidden pt-4">
                <FeatureLiveDemo mode={activePreview} onClose={() => setActivePreview(null)} />
              </div>
            </MotionDiv>
          </div>
        )}
      </AnimatePresence>
    </PublicShell>
  );
}
