import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, MessageCircle, ClipboardCheck, Layers, FileText, Upload, ArrowRight, Play, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import PublicShell from '../components/layout/PublicShell';
import SageMark from '../components/ui/SageMark';
import FeatureLiveDemo from '../components/features/FeatureLiveDemo';
import useAuthStore from '../store/authStore';
import SEO from '../components/common/SEO';
import { ArcadeEmbed } from '../components/common/ArcadeEmbed';

const MotionDiv = motion.div;

const features = [
  {
    icon: BookOpen,
    title: 'Learn Mode',
    text: 'Step-by-step learning modules auto-generated from your documents with periodic comprehension checks.',
    demo: true,
  },
  {
    icon: MessageCircle,
    title: 'Chat Mode',
    text: 'Natural language interface with your personal knowledge base. Get answers with direct source citations.',
    demo: true,
  },
  {
    icon: ClipboardCheck,
    title: 'Quiz Mode',
    text: 'Verify mastery with dynamically generated assessments that adapt to your knowledge gaps.',
    demo: true,
  },
  {
    icon: Layers,
    title: 'Flashcards',
    text: 'AI-distilled study deck for quick review, powered by active recall and spaced repetition.',
    demo: true,
  },
];

const studyUseCases = [
  {
    icon: FileText,
    title: 'Study from real course material',
    text: 'Upload textbooks, lecture slides, class notes, lab manuals, and research papers, then study from the exact material your class or project uses.',
  },
  {
    icon: ClipboardCheck,
    title: 'Prepare for quizzes, tests, and exams',
    text: 'Turn dense reading into practice questions, revision modules, and flashcards so exam prep stays focused and measurable.',
  },
  {
    icon: MessageCircle,
    title: 'Get AI help with source context',
    text: 'Ask follow-up questions, request summaries, or clarify difficult topics while staying anchored to the passages that matter.',
  },
];

const studyPlatformLandscape = [
  {
    name: 'StudyRAG',
    bestFor: 'Document-grounded studying',
    text: 'Strongest when you want one workflow for PDFs, notes, citation-backed AI chat, quizzes, flashcards, and guided study modules.',
  },
  {
    name: 'Quizlet',
    bestFor: 'Fast flashcard review',
    text: 'Popular for quick deck creation and memorization when students already know the material they want to rehearse.',
  },
  {
    name: 'Anki',
    bestFor: 'Spaced repetition power users',
    text: 'A favorite for long-term recall, custom decks, and heavy memorization workflows such as language study or medical review.',
  },
  {
    name: 'Khan Academy',
    bestFor: 'Structured concept lessons',
    text: 'Useful for guided explanations and foundational learning, especially in school-level math, science, and test prep topics.',
  },
  {
    name: 'Coursera',
    bestFor: 'Course-based online learning',
    text: 'Helpful when you want university-style classes, certificates, or a full course experience instead of a document study tool.',
  },
  {
    name: 'edX',
    bestFor: 'Academic online programs',
    text: 'Works well for learners who want institution-led courses, programs, and short classes from established providers.',
  },
  {
    name: 'Udemy',
    bestFor: 'Practical skill tutorials',
    text: 'Common for affordable instructor-led courses across technical, business, and creative topics with self-paced delivery.',
  },
  {
    name: 'StudySmarter',
    bestFor: 'General revision support',
    text: 'A broad student tool for revision, study sets, and planning when you want an all-purpose school companion.',
  },
  {
    name: 'Brainscape',
    bestFor: 'Premade flashcard libraries',
    text: 'Useful for flashcard-first review when speed and ready-made decks matter more than studying directly from your own documents.',
  },
  {
    name: 'ChatGPT',
    bestFor: 'General tutoring and brainstorming',
    text: 'Helpful for broad explanations and idea generation, especially when paired with trustworthy source material and careful prompting.',
  },
];

const faqItems = [
  {
    question: 'What is StudyRAG?',
    answer: 'StudyRAG is an AI study platform that turns lecture notes, PDFs, slides, textbooks, and research material into grounded chat, learning modules, quizzes, and flashcards. Its core advantage is that the AI works from your source material instead of answering from generic memory alone.',
  },
  {
    question: 'How does StudyRAG help with exam prep?',
    answer: 'StudyRAG helps with exam prep by converting your study material into guided review flows, practice questions, recap explanations, and flashcards. That makes it useful for revision week, mock testing, and finding weak areas before an exam.',
  },
  {
    question: 'Can StudyRAG turn PDFs and notes into flashcards and quizzes?',
    answer: 'Yes. StudyRAG is built to generate flashcards, quizzes, and study modules from uploaded learning material such as PDFs, lecture handouts, textbooks, and notes so you can move from reading to active recall faster.',
  },
  {
    question: 'Is StudyRAG better than generic AI chat for studying?',
    answer: 'StudyRAG is usually the better fit when your studying depends on specific documents. Generic AI chat is useful for broad explanation, but StudyRAG is designed to retrieve relevant passages from your uploaded material and keep answers closer to those sources.',
  },
  {
    question: 'What are the top study platforms students compare today?',
    answer: 'Students often compare StudyRAG with tools such as Quizlet, Anki, Khan Academy, Coursera, edX, Udemy, StudySmarter, Brainscape, and general AI assistants like ChatGPT. The right choice depends on whether you need courses, flashcards, or document-grounded AI study help.',
  },
  {
    question: 'Which study platform is best for notes, textbooks, and lecture slides?',
    answer: 'If your workflow starts with your own notes, textbooks, lecture slides, and PDFs, a document-grounded tool like StudyRAG is a stronger fit than a course marketplace or flashcard-only tool because it is built around the material you already have.',
  },
  {
    question: 'Does StudyRAG work for STEM subjects and research-heavy courses?',
    answer: 'Yes. StudyRAG is designed for subjects where wording, formulas, and source context matter. That makes it useful for STEM courses, technical subjects, and research-heavy study where students need answers tied back to the material they uploaded.',
  },
  {
    question: 'Can I use StudyRAG for self-study as well as school?',
    answer: 'Yes. StudyRAG works for formal education, certification prep, independent learning, and professional upskilling because the workflow starts with any material you want to understand, revise, and recall more effectively.',
  },
  {
    question: 'Is there a free StudyRAG plan?',
    answer: 'Yes. StudyRAG offers a free plan so students can start uploading material and testing the workflow before deciding whether they need higher document limits, more chats, or advanced features.',
  },
];

const homeSchema = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'StudyRAG',
    url: 'https://studyrag.co',
    description: 'StudyRAG is an AI study platform for turning notes, PDFs, textbooks, and lecture slides into guided study workflows.',
    inLanguage: 'en',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: 'https://studyrag.co/chat?q={search_term_string}',
      },
      'query-input': 'required name=search_term_string',
    },
  },
  {
    '@context': 'https://schema.org',
    '@type': 'SiteLinksSearchBox',
    url: 'https://studyrag.co',
    potentialAction: [
      {
        '@type': 'SearchAction',
        target: 'https://studyrag.co/chat?q={search_term_string}',
        'query-input': 'required name=search_term_string',
      },
    ],
  },
  {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'StudyRAG Navigation',
    itemListElement: [
      {
        '@type': 'SiteNavigationElement',
        position: 1,
        name: 'Features',
        description: 'Explore AI chat, quizzes, flashcards, study modules, and exam prep tools built from your own documents.',
        url: 'https://studyrag.co/features',
      },
      {
        '@type': 'SiteNavigationElement',
        position: 2,
        name: 'Pricing',
        description: 'Free, Basic, Pro, and Max plans. Start free — no credit card required.',
        url: 'https://studyrag.co/pricing',
      },
      {
        '@type': 'SiteNavigationElement',
        position: 3,
        name: 'About',
        description: 'Learn about the team and mission behind StudyRAG.',
        url: 'https://studyrag.co/about',
      },
      {
        '@type': 'SiteNavigationElement',
        position: 4,
        name: 'AI Chat',
        description: 'Chat with your PDFs, lecture notes, and textbooks using document-grounded AI.',
        url: 'https://studyrag.co/chat',
      },
      {
        '@type': 'SiteNavigationElement',
        position: 5,
        name: 'Flashcards',
        description: 'Auto-generate spaced-repetition flashcard decks from your study materials.',
        url: 'https://studyrag.co/flashcards',
      },
      {
        '@type': 'SiteNavigationElement',
        position: 6,
        name: 'Quiz Mode',
        description: 'Adaptive AI quizzes that target your weak areas based on your own notes.',
        url: 'https://studyrag.co/quiz',
      },
    ],
  },
  {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'StudyRAG',
    operatingSystem: 'Web',
    applicationCategory: 'EducationApplication',
    url: 'https://studyrag.co',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    featureList: [
      'Document-grounded AI chat',
      'Learning modules',
      'Quiz generation',
      'Flashcard generation',
      'Study workflows for notes and PDFs',
    ],
    description: 'AI-powered study software that helps students learn from their own documents using grounded retrieval and interactive revision tools.',
  },
  {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  },
];

const steps = [
  { n: '1', title: 'Upload and index', text: 'Add PDFs, lecture notes, study guides or links. StudyRAG parses and indexes them.' },
  { n: '2', title: 'Retrieve context', text: 'For every question, the passages most relevant to it are pulled from your material.' },
  { n: '3', title: 'Learn and recall', text: 'Move into chat, quizzes and flashcards to understand concepts and remember them longer.' },
];

const H2 = 'font-wide text-2xl';

export default function Home() {
  const { initialize } = useAuthStore();
  const [activePreview, setActivePreview] = useState(null);
  const [showArcade, setShowArcade] = useState(false);

  useEffect(() => { initialize(); }, [initialize]);

  return (
    <PublicShell sheetClassName="gap-9">
      <SEO
        title="AI Study Platform for Notes, PDFs, Flashcards, and Exam Prep"
        description="StudyRAG turns lecture notes, PDFs, textbooks, and research papers into grounded AI chat, study modules, quizzes, and flashcards for exam prep and deep understanding."
        canonical="/"
        keywords={[
          'ai study platform',
          'study app for pdfs',
          'exam prep ai',
          'flashcards from notes',
          'quiz generator from pdf',
          'study with lecture slides',
          'document based ai study tool',
          'best study platform for students',
        ]}
        schema={homeSchema}
      />

      <section className="grid items-center gap-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr))]">
        <div className="stagger flex flex-col gap-4">
          <h1 className="font-wide text-[clamp(36px,4.4vw,54px)] leading-none [text-wrap:balance]" style={{ letterSpacing: '-0.03em' }}>
            Master any subject from your own notes.
          </h1>
          <p className="max-w-[440px] text-[15px] leading-[1.55] text-gray-500 [text-wrap:pretty]">
            Upload lecture slides, textbooks and PDFs. StudyRAG turns them into guided lessons, source-cited chat, quizzes and flashcards built for exam prep.
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Link to="/documents" className="btn btn-primary btn-lg gap-1.5 hover:text-white">
              <Upload className="h-4 w-4" />
              Upload a document
            </Link>
            <button type="button" onClick={() => setShowArcade(true)} className="btn btn-soft btn-lg gap-1.5">
              <Play className="h-4 w-4" />
              Watch demo
            </button>
          </div>
          <span className="text-xs text-gray-400">Free plan includes 3 documents and 75 chats a month.</span>
        </div>

        <div className="rise flex flex-col gap-2 rounded-[20px] bg-[#EEF3F8] p-3.5" style={{ animationDelay: '80ms' }} aria-hidden="true">
          <div className="max-w-[80%] self-end rounded-[14px] rounded-br-[4px] bg-white px-3.5 py-2.5 text-[13px] leading-normal">
            What&apos;s the difference between fiscal and monetary policy?
          </div>
          <div className="flex flex-col gap-2 rounded-[14px] bg-white px-4 py-3.5 text-[13px] leading-[1.6] text-gray-800">
            <div className="flex items-center gap-2">
              <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-ink text-white"><SageMark size={13} /></span>
              <span className="text-xs font-semibold text-ink">Sage</span>
            </div>
            <p>
              <b>Fiscal policy</b> is the government changing taxes and spending. <b>Monetary policy</b> is the central bank changing interest rates and the money supply.
              <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded bg-sky-100 align-[1px] text-[10px] font-bold text-sky-800">1</span>
            </p>
            <div className="rounded-lg bg-[#F6F8FA] px-2.5 py-2 text-xs text-gray-500">
              <b className="text-ink">1 · Macroeconomics Lecture 6, slide 12</b>
              <br />
              &ldquo;Fiscal policy operates through the government budget…&rdquo;
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[['Quiz', '8 / 10'], ['Cards due', '18'], ['Module', '5 of 12']].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-white px-3 py-2.5">
                <div className="text-[11px] text-gray-500">{label}</div>
                <div className="mt-0.5 text-[13px] font-semibold">{value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="features" className="flex flex-col gap-3.5">
        <h2 className={H2}>Four ways to study</h2>
        <div className="stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
          {features.map((item, i) => (
            <button
              key={item.title}
              type="button"
              onClick={() => setActivePreview(item.title)}
              className="group flex flex-col gap-1.5 rounded-2xl bg-tile p-4 text-left transition-[background-color,scale] duration-150 hover:bg-[#EBEFF4] active:scale-[0.98]"
            >
              <span className="text-[11px] font-bold tabular-nums text-sky-700">{String(i + 1).padStart(2, '0')}</span>
              <span className="text-[15px] font-semibold">{item.title.replace(' Mode', '')}</span>
              <span className="text-[13px] leading-normal text-gray-500 [text-wrap:pretty]">{item.text}</span>
              <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                Try it
                <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-7 border-t border-gray-100 pt-8 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        <div className="flex flex-col gap-2.5">
          <h2 className={`${H2} leading-[1.05]`}>How it works</h2>
          <p className="max-w-[320px] text-sm leading-[1.55] text-gray-500">
            Answers stay close to your material instead of drifting into generic guesses.
          </p>
        </div>
        <div className="flex flex-col">
          {steps.map((s) => (
            <div key={s.n} className="grid gap-3 border-b border-gray-100 py-3.5 [grid-template-columns:44px_minmax(0,1fr)]">
              <span className="font-wide text-xl text-[#A9B3C4]">{s.n}</span>
              <div>
                <div className="text-[15px] font-semibold">{s.title}</div>
                <div className="mt-0.5 text-[13px] leading-normal text-gray-500">{s.text}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className={H2}>Built for how students study</h2>
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
          {studyUseCases.map((u) => (
            <div key={u.title} className="flex flex-col gap-1.5 rounded-2xl border border-line p-4">
              <span className="text-[15px] font-semibold">{u.title}</span>
              <span className="text-[13px] leading-normal text-gray-500 [text-wrap:pretty]">{u.text}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3.5 border-t border-gray-100 pt-8">
        <h2 className={H2}>Where StudyRAG fits</h2>
        <p className="max-w-[560px] text-sm leading-[1.55] text-gray-500">
          StudyRAG is strongest when your studying starts with your own material and you want one place to chat with it, understand it, test yourself on it and remember it. Other tools do other jobs well.
        </p>
        <div className="grid gap-x-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
          {studyPlatformLandscape.map((p) => (
            <div key={p.name} className="border-b border-gray-100 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold">{p.name}</span>
                <span className="text-xs text-gray-500">{p.bestFor}</span>
              </div>
              <p className="mt-1 text-[13px] leading-normal text-gray-500">{p.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className={H2}>Questions and answers</h2>
        <div className="grid gap-x-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))]">
          {faqItems.map((item) => (
            <article key={item.question} className="border-b border-gray-100 py-3.5">
              <h3 className="text-[15px] font-semibold">{item.question}</h3>
              <p className="mt-1 text-[13px] leading-normal text-gray-500">{item.answer}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-5 rounded-[20px] bg-ink p-7 text-white">
        <div>
          <h2 className="font-wide text-[26px]">Bring your first document.</h2>
          <p className="mt-1.5 text-sm text-[#A9B3C4]">Free to start. No card needed.</p>
        </div>
        <div className="flex gap-1.5">
          <Link to="/documents" className="btn btn-lg bg-white text-ink hover:bg-gray-100 hover:text-ink">Get started</Link>
          <Link to="/pricing" className="btn btn-lg bg-white/10 text-white hover:bg-white/15 hover:text-white">See pricing</Link>
        </div>
      </section>

      <AnimatePresence>
        {showArcade && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
            <MotionDiv
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setShowArcade(false)}
              className="absolute inset-0 bg-ink/60"
            />
            <MotionDiv
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="relative z-10 w-full max-w-4xl overflow-hidden rounded-[20px] bg-white shadow-[0_16px_40px_rgba(11,18,32,0.14)]"
            >
              <button
                type="button"
                onClick={() => setShowArcade(false)}
                aria-label="Close demo"
                className="btn btn-soft btn-icon absolute right-4 top-4 z-[120]"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="p-4 sm:p-6">
                <ArcadeEmbed />
              </div>
            </MotionDiv>
          </div>
        )}
      </AnimatePresence>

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
