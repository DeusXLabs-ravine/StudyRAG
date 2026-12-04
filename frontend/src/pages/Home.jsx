import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, Play, X, Check, ArrowRight, ChartLine, FlaskConical, Network } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import PublicShell from '../components/layout/PublicShell';
import SageMark from '../components/ui/SageMark';
import FeatureLiveDemo from '../components/features/FeatureLiveDemo';
import useAuthStore from '../store/authStore';
import SEO from '../components/common/SEO';
import { ArcadeEmbed } from '../components/common/ArcadeEmbed';

const MotionDiv = motion.div;

const studyUseCases = [
  {
    title: 'Study from real course material',
    text: 'Upload textbooks, lecture slides, class notes, lab manuals, and research papers, then study from the exact material your class or project uses.',
  },
  {
    title: 'Prepare for quizzes, tests, and exams',
    text: 'Turn dense reading into practice questions, revision modules, and flashcards so exam prep stays focused and measurable.',
  },
  {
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
  { n: '01', title: 'Upload and index', text: 'Add PDFs, lecture notes, study guides or links. StudyRAG parses and indexes them.' },
  { n: '02', title: 'Retrieve context', text: 'For every question, the passages most relevant to it are pulled from your material.' },
  { n: '03', title: 'Learn and recall', text: 'Move into chat, quizzes and flashcards to understand concepts and remember them longer.' },
];

const photo = (id, w) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=80&w=${w}`;
const PHOTOS = {
  hero: photo('1514369118554-e20d93546b30', 1400),
  flashcards: photo('1598981457915-aea220950616', 1200),
  students: photo('1792632201246-3d0995503d8a', 1000),
};

const courses = [
  { name: 'Macroeconomics', progress: 72, chip: 'Module 5 of 12', icon: ChartLine, art: 'bg-[linear-gradient(140deg,#86CEFB,#5AAEF8_45%,#3E95F2)] text-white', ring: '#3E95F2' },
  { name: 'Organic Chemistry', progress: 41, chip: '18 cards due', icon: FlaskConical, art: 'bg-[#D4F25A] text-[#0E1116]', ring: '#84A80F' },
  { name: 'Data Structures', progress: 90, chip: 'Quiz 8 / 10', icon: Network, art: 'bg-[#0E1116] text-white', ring: '#3E95F2' },
];

// Display type for this page: wide Archivo at its heaviest.
const HD = 'font-wide !font-[900] !tracking-[-0.035em]';
const H2 = `${HD} text-[clamp(32px,4vw,52px)] leading-[0.95]`;
const TILE = 'relative overflow-hidden rounded-[22px] bg-[#F2F4F6]';
const BTN_BLUE = 'btn btn-lg bg-[#2A72E0] text-white hover:bg-[#1F62CC] hover:text-white';
const MODE_TITLE = `${HD} text-[28px] !tracking-[-0.025em]`;

function TryIt({ mode, onOpen, className }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(mode)}
      aria-label={`Try ${mode.replace(' Mode', '')}`}
      className={`inline-flex h-8 items-center gap-1 self-start rounded-full px-3 text-xs font-semibold ${className}`}
    >
      Try it
      <ArrowRight className="h-3 w-3" />
    </button>
  );
}

function Dialog({ open, onClose, className, children }) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
          <MotionDiv
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-ink/60"
          />
          <MotionDiv
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className={`relative z-10 w-full overflow-hidden rounded-[20px] bg-white shadow-[0_16px_40px_rgba(11,18,32,0.14)] ${className}`}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close demo"
              className="btn btn-soft btn-icon absolute right-4 top-4 z-[120]"
            >
              <X className="h-4 w-4" />
            </button>
            {children}
          </MotionDiv>
        </div>
      )}
    </AnimatePresence>
  );
}

function HeroShot() {
  return (
    <div aria-hidden="true" className={`${TILE} flex min-h-[460px] flex-col justify-between gap-4 !bg-[#D9DEE3] p-[18px]`}>
      <img src={PHOTOS.hero} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
      <div className="relative flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-end gap-4 rounded-[18px] bg-[#0E1116]/70 px-4 py-3.5 text-white backdrop-blur-md">
          <div>
            <div className="text-xs text-[#C9D0DA]">This week&rsquo;s quizzes</div>
            <div className={`${HD} mt-1.5 text-[30px] leading-none`}>8 / 10</div>
            <div className="mt-1 text-[11px] text-[#C9D0DA]">Macroeconomics</div>
          </div>
          <div className="flex h-14 items-end gap-[5px]">
            <span className="h-[40%] w-3.5 rounded bg-white/30" />
            <span className="h-[55%] w-3.5 rounded bg-white/30" />
            <span className="h-[48%] w-3.5 rounded bg-white/30" />
            <span className="h-full w-3.5 rounded bg-[#D4F25A]" />
          </div>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-semibold">
          <span className="h-2 w-2 rounded-full bg-[#2A72E0]" />
          Module 5 of 12
        </span>
      </div>
      <div className="relative flex max-w-[420px] flex-col gap-2 self-end">
        <div className="max-w-[85%] self-end rounded-[14px] rounded-br-[4px] bg-[#2A72E0] px-3.5 py-2.5 text-[13px] leading-normal text-white shadow-[0_12px_30px_-12px_rgba(0,0,0,0.4)]">
          What&rsquo;s the difference between fiscal and monetary policy?
        </div>
        <div className="flex flex-col gap-2 rounded-2xl bg-white px-4 py-3.5 text-[13px] leading-[1.6] text-gray-800 shadow-[0_20px_40px_-16px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-2">
            <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-[#0E1116] text-white"><SageMark size={13} /></span>
            <span className="text-xs font-semibold text-[#0E1116]">Sage</span>
          </div>
          <p>
            <b>Fiscal policy</b> is the government changing taxes and spending. <b>Monetary policy</b> is the central bank changing interest rates and the money supply.
            <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded bg-sky-100 align-[1px] text-[10px] font-bold text-sky-800">1</span>
          </p>
          <div className="rounded-lg bg-[#F2F4F6] px-2.5 py-2 text-xs text-gray-500">
            <b className="text-[#0E1116]">1 &middot; Macroeconomics Lecture 6, slide 12</b>
            <br />
            &ldquo;Fiscal policy operates through the government budget&hellip;&rdquo;
          </div>
        </div>
      </div>
    </div>
  );
}

function CourseCard({ name, progress, chip, icon, art, ring }) {
  const Icon = icon;
  return (
    <div className="flex flex-col gap-3 rounded-[18px] border border-[#E5E8EC] p-2 pb-3.5">
      <div className={`grid h-[72px] place-items-center rounded-xl ${art}`}>
        <Icon className="h-[30px] w-[30px]" strokeWidth={1.8} />
      </div>
      <span className="px-1.5 text-sm font-semibold leading-[1.3]">{name}</span>
      <div className="flex items-center gap-2 px-1.5">
        <svg width="30" height="30" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="14" fill="none" stroke="#E5E8EC" strokeWidth="4" />
          <circle cx="18" cy="18" r="14" fill="none" stroke={ring} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${Math.round(progress * 0.88)} 88`} transform="rotate(-90 18 18)" />
        </svg>
        <div>
          <div className="text-[11px] text-gray-500">Progress</div>
          <div className="text-[13px] font-bold">{progress}%</div>
        </div>
      </div>
      <div className="px-1.5">
        <span className="rounded-full bg-[#F2F4F6] px-2 py-[3px] text-[11px] text-gray-500">{chip}</span>
      </div>
    </div>
  );
}

function FourModes({ onOpen }) {
  const check = (
    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#2A72E0] text-white">
      <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
    </span>
  );

  return (
    <section id="features" className="flex flex-col gap-3.5 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4 px-1.5">
        <h2 className={H2}>Four ways<br />to study</h2>
        <p className="max-w-[320px] text-sm leading-[1.55] text-gray-500">
          One upload feeds all four. Switch modes whenever the material needs a different angle.
        </p>
      </div>

      <div className="grid gap-3.5 min-[901px]:grid-cols-6">
        <div className={`${TILE} grid items-center gap-[22px] bg-[linear-gradient(140deg,#86CEFB,#5AAEF8_45%,#3E95F2)] p-6 text-[#0B1A33] [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))] min-[901px]:col-span-4`}>
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold">01</span>
            <h3 className={MODE_TITLE}>Learn</h3>
            <p className="text-sm leading-[1.55] text-[#14294A]">Step-by-step modules generated from your documents, with comprehension checks along the way.</p>
            <TryIt mode="Learn Mode" onOpen={onOpen} className="bg-white text-[#0E1116]" />
          </div>
          <div aria-hidden="true" className="flex rotate-[1.5deg] flex-col gap-0.5 rounded-2xl bg-white p-3.5 text-[13px] text-[#0E1116] shadow-[0_20px_40px_-20px_rgba(0,0,0,0.45)]">
            {['Aggregate demand', 'The multiplier effect'].map((done) => (
              <div key={done} className="flex items-center gap-2.5 px-1 py-2">
                {check}
                <span className="text-gray-500 line-through">{done}</span>
              </div>
            ))}
            <div className="flex items-center gap-2.5 rounded-[10px] bg-[#E8F3FE] px-2.5 py-2">
              <span className="h-5 w-5 shrink-0 rounded-full shadow-[inset_0_0_0_2px_#2A72E0]" />
              <span className="font-semibold">Fiscal vs monetary policy</span>
              <span className="ml-auto whitespace-nowrap text-[11px] font-semibold text-[#1F62CC]">In progress</span>
            </div>
            <div className="flex items-center gap-2.5 px-1 py-2">
              <span className="h-5 w-5 shrink-0 rounded-full shadow-[inset_0_0_0_2px_#D5DAE0]" />
              <span className="text-gray-500">Inflation targeting</span>
            </div>
          </div>
        </div>

        <div className={`${TILE} flex flex-col gap-2 !bg-[#0E1116] p-6 text-white min-[901px]:col-span-2`}>
          <span className="text-xs font-semibold text-[#9AA3B0]">02</span>
          <h3 className={MODE_TITLE}>Chat</h3>
          <p className="text-sm leading-[1.55] text-[#B8C0CC]">Ask questions about your material and get answers that cite the page they came from.</p>
          <TryIt mode="Chat Mode" onOpen={onOpen} className="bg-white text-[#0E1116]" />
          <div aria-hidden="true" className="mt-auto flex flex-col items-start gap-1.5 pt-3.5">
            {['Lecture 6, slide 12', 'Textbook ch. 9, p. 214'].map((source, i) => (
              <span key={source} className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C222B] px-2.5 py-1.5 text-xs text-[#DCE2EA]">
                <span className="rounded bg-[#2A72E0] px-[5px] py-px text-[10px] font-bold text-white">{i + 1}</span>
                {source}
              </span>
            ))}
          </div>
        </div>

        <div className={`${TILE} flex flex-col gap-4 !bg-[#D4F25A] p-6 min-[901px]:col-span-3`}>
          <div className="flex flex-col gap-2 text-[#2E3A0B]">
            <span className="text-xs font-semibold">03</span>
            <h3 className={`${MODE_TITLE} text-[#0E1116]`}>Quiz</h3>
            <p className="text-sm leading-[1.55]">Adaptive questions that focus on the topics you keep missing.</p>
            <TryIt mode="Quiz Mode" onOpen={onOpen} className="bg-[#0E1116] text-white" />
          </div>
          <div aria-hidden="true" className="mt-auto flex flex-col gap-1.5 rounded-2xl bg-white p-3.5 text-[13px]">
            <span className="mb-1 font-semibold">Who sets the base interest rate?</span>
            <span className="rounded-[10px] px-3 py-[9px] text-gray-500 shadow-[inset_0_0_0_1px_#E5E8EC]">The Treasury</span>
            <span className="flex justify-between rounded-[10px] bg-[#E8F3FE] px-3 py-[9px] font-semibold shadow-[inset_0_0_0_1.5px_#2A72E0]">
              The central bank <Check className="h-3.5 w-3.5 text-[#2A72E0]" strokeWidth={3} />
            </span>
            <span className="rounded-[10px] px-3 py-[9px] text-gray-500 shadow-[inset_0_0_0_1px_#E5E8EC]">Parliament</span>
          </div>
        </div>

        <div className={`${TILE} flex flex-col gap-4 !bg-[#3A3F47] p-6 text-white min-[901px]:col-span-3`}>
          <img src={PHOTOS.flashcards} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(14,17,22,0.78),rgba(14,17,22,0.35)_55%,rgba(14,17,22,0.15))]" />
          <div className="relative flex flex-col gap-2">
            <span className="text-xs font-semibold text-[#DCE2EA]">04</span>
            <h3 className={MODE_TITLE}>Flashcards</h3>
            <p className="text-sm leading-[1.55] text-[#E8ECF1]">Decks distilled from your notes, scheduled with spaced repetition.</p>
            <TryIt mode="Flashcards" onOpen={onOpen} className="bg-white text-[#0E1116]" />
          </div>
          <div aria-hidden="true" className="relative mt-auto pt-2 text-[#0E1116]">
            <div className="absolute left-3.5 right-3.5 top-0 h-[30px] rounded-[14px] bg-white/55" />
            <div className="relative flex flex-col items-center gap-3.5 rounded-2xl bg-white px-3.5 pb-3.5 pt-[18px] text-center">
              <span className="text-[11px] text-gray-500">18 due today</span>
              <span className="text-[15px] font-semibold">What does a contractionary fiscal policy do?</span>
              <div className="flex w-full gap-1.5 text-xs font-semibold">
                <span className="flex-1 rounded-[10px] bg-[#F2F4F6] p-2">Again</span>
                <span className="flex-1 rounded-[10px] bg-[#F2F4F6] p-2">Good</span>
                <span className="flex-1 rounded-[10px] bg-[#0E1116] p-2 text-white">Easy</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const { initialize } = useAuthStore();
  const [activePreview, setActivePreview] = useState(null);
  const [showArcade, setShowArcade] = useState(false);

  useEffect(() => { initialize(); }, [initialize]);

  return (
    <PublicShell footerClassName="mx-auto w-full max-w-[1240px]" sheetClassName="mx-auto w-full max-w-[1240px] !gap-3.5 !rounded-[30px] !px-4 !pb-4">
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

      <section className="grid gap-3.5 min-[901px]:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3.5">
          <div className="stagger flex flex-1 flex-col justify-center gap-5 px-[18px] pb-7 pt-10">
            <h1 className={`${HD} text-[clamp(40px,5.2vw,70px)] leading-[0.95] [text-wrap:balance]`}>
              Master any subject from your own notes.
            </h1>
            <p className="max-w-[400px] text-[15px] leading-[1.55] text-gray-500 [text-wrap:pretty]">
              Upload lecture slides, textbooks and PDFs. StudyRAG turns them into guided lessons, source-cited chat, quizzes and flashcards built for exam prep.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Link to="/documents" className={BTN_BLUE}>
                <Upload className="h-4 w-4" />
                Upload a document
              </Link>
              <Link to="/pricing" className="btn btn-soft btn-lg">See pricing</Link>
            </div>
          </div>
          <div className="grid gap-2.5 min-[561px]:grid-cols-3">
            <div className={`${TILE} flex min-h-[120px] flex-col justify-between !bg-[#D4F25A] p-4 text-xs text-[#2E3A0B]`}>
              <span>Free plan</span>
              <div>
                <div className={`${HD} text-[34px] leading-none text-[#0E1116]`}>3</div>
                <div className="mt-1">documents</div>
              </div>
            </div>
            <div className={`${TILE} flex min-h-[120px] flex-col justify-between p-4 text-xs text-gray-500`}>
              <span>Every month</span>
              <div>
                <div className={`${HD} text-[34px] leading-none text-[#0E1116]`}>75</div>
                <div className="mt-1">chats, no card needed</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowArcade(true)}
              className="flex min-h-[120px] flex-col justify-between rounded-[22px] bg-[#0E1116] p-4 text-left text-white"
            >
              <span className="text-[13px] font-semibold">Watch demo</span>
              <span className="flex w-full items-end justify-between gap-2">
                <span className="text-xs text-[#B8C0CC]">See it in action</span>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[#0E1116]">
                  <Play className="h-3 w-3 fill-current" />
                </span>
              </span>
            </button>
          </div>
        </div>

        <div className="rise flex flex-col gap-3.5" style={{ animationDelay: '80ms' }}>
          <HeroShot />
          <div aria-hidden="true" className="flex flex-col gap-3.5">
            <span className={`${HD} px-1 pt-1 text-[22px] !tracking-[-0.025em]`}>Pick up where you left off</span>
            <div className="grid gap-2.5 min-[561px]:grid-cols-3">
              {courses.map((course) => <CourseCard key={course.name} {...course} />)}
            </div>
          </div>
        </div>
      </section>

      <FourModes onOpen={setActivePreview} />

      <section className="grid gap-7 px-1.5 pb-2 pt-12 [grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))]">
        <div className="flex flex-col gap-3">
          <h2 className={H2}>How it<br />works</h2>
          <p className="max-w-[300px] text-sm leading-[1.55] text-gray-500">
            Answers stay close to your material instead of drifting into generic guesses.
          </p>
        </div>
        {steps.map((s) => (
          <div key={s.n} className="flex flex-col gap-2.5 border-t-2 border-[#0E1116] pt-4">
            <span className={`${HD} text-[15px] !tracking-normal`}>{s.n}</span>
            <h3 className="text-[17px] font-bold">{s.title}</h3>
            <p className="text-sm leading-[1.55] text-gray-500">{s.text}</p>
          </div>
        ))}
      </section>

      <section className="grid items-center gap-9 px-1.5 pb-2 pt-10 min-[901px]:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className={`${TILE} flex min-h-[380px] items-end !bg-[#2B2F36] p-6`}>
          <img src={PHOTOS.students} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(14,17,22,0.85),rgba(14,17,22,0.2)_60%,transparent)]" />
          <h2 className={`${HD} relative text-[clamp(30px,3.4vw,46px)] leading-[0.95] text-white`}>Built for how students study</h2>
        </div>
        <div className="flex flex-col justify-center">
          {studyUseCases.map((u) => (
            <div key={u.title} className="grid gap-x-6 gap-y-2 border-b border-[#E5E8EC] py-[18px] [grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))]">
              <h3 className="flex items-baseline gap-2.5 text-[17px] font-bold">
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-[#2A72E0]" />
                {u.title}
              </h3>
              <p className="text-sm leading-[1.55] text-gray-500">{u.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3.5 px-1.5 pt-12">
        <h2 className={H2}>Where StudyRAG fits</h2>
        <p className="max-w-[560px] text-sm leading-[1.55] text-gray-500">
          StudyRAG is strongest when your studying starts with your own material and you want one place to chat with it, understand it, test yourself on it and remember it. Other tools do other jobs well.
        </p>
        <div className="grid gap-x-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
          {studyPlatformLandscape.map((p) => (
            <div key={p.name} className="border-b border-[#E5E8EC] py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold">{p.name}</span>
                <span className="text-xs text-gray-500">{p.bestFor}</span>
              </div>
              <p className="mt-1 text-[13px] leading-normal text-gray-500">{p.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3.5 px-1.5 pt-12">
        <h2 className={H2}>Questions and answers</h2>
        <div className="grid gap-x-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))]">
          {faqItems.map((item) => (
            <article key={item.question} className="border-b border-[#E5E8EC] py-3.5">
              <h3 className="text-[15px] font-semibold">{item.question}</h3>
              <p className="mt-1 text-[13px] leading-normal text-gray-500">{item.answer}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={`${TILE} mt-10 flex flex-wrap items-end justify-between gap-6 !bg-[#0E1116] px-8 py-11 text-white`}>
        <div aria-hidden="true" className="absolute -right-10 -top-[60px] hidden min-[561px]:block h-[220px] w-[220px] rotate-[18deg] rounded-[40px] bg-[#D4F25A]" />
        <div aria-hidden="true" className="absolute -top-[30px] right-[150px] hidden min-[561px]:block h-[90px] w-[90px] rounded-full bg-[#2A72E0]" />
        <div className="relative flex flex-col gap-2.5">
          <h2 className={`${HD} text-[clamp(34px,4.6vw,60px)] leading-[0.95]`}>Bring your first<br />document.</h2>
          <p className="text-[15px] text-[#B8C0CC]">Free to start. No card needed.</p>
        </div>
        <div className="relative flex flex-wrap gap-1.5">
          <Link to="/documents" className={BTN_BLUE}>Get started</Link>
          <Link to="/pricing" className="btn btn-lg bg-[#1C222B] text-white hover:text-white">See pricing</Link>
        </div>
      </section>

      <Dialog open={showArcade} onClose={() => setShowArcade(false)} className="max-w-4xl">
        <div className="p-4 sm:p-6">
          <ArcadeEmbed />
        </div>
      </Dialog>

      <Dialog open={Boolean(activePreview)} onClose={() => setActivePreview(null)} className="flex max-h-[90vh] max-w-3xl flex-col">
        <div className="flex-1 overflow-y-auto overflow-x-hidden pt-4">
          {activePreview && <FeatureLiveDemo mode={activePreview} onClose={() => setActivePreview(null)} />}
        </div>
      </Dialog>
    </PublicShell>
  );
}
