import PublicShell from '../components/layout/PublicShell';
import { Target, Users, Shield, Search, BookOpen, Brain } from 'lucide-react';
import SEO from '../components/common/SEO';

const principles = [
  {
    icon: Shield,
    title: 'Evidence-first responses',
    desc: 'Study help is more useful when the answer stays close to the source material the learner is actually using.',
  },
  {
    icon: Search,
    title: 'Retrieval before generation',
    desc: 'StudyRAG is built around finding relevant passages before the AI explains, summarizes, or quizzes the learner.',
  },
  {
    icon: Users,
    title: 'Built for real learners',
    desc: 'The platform is designed for students, researchers, and professionals who learn from dense notes and documents.',
  },
];

const audiences = [
  {
    icon: BookOpen,
    title: 'Students',
    text: 'Use StudyRAG to revise from lecture slides, textbooks, reading packets, and class notes without losing the original context.',
  },
  {
    icon: Brain,
    title: 'Researchers',
    text: 'Move through long papers, literature reviews, and technical documents with grounded summaries and follow-up questions.',
  },
  {
    icon: Target,
    title: 'Professionals',
    text: 'Study certifications, manuals, playbooks, and training material with AI support that is still anchored to the source.',
  },
];

const aboutSchema = {
  '@context': 'https://schema.org',
  '@type': 'AboutPage',
  name: 'About StudyRAG',
  url: 'https://studyrag.co/about',
  description: 'Learn about StudyRAG, an evidence-first AI study platform designed around retrieval, source material, and active learning.',
};

const pillars = [
  { title: 'Source-grounded answers', desc: 'Designed to keep study help closer to your uploaded material.' },
  { title: 'Document-first workflow', desc: 'Built around notes, slides, PDFs, readings and research documents.' },
  { title: 'Study-focused experience', desc: 'Made for understanding, revision, self-testing and longer-term recall.' },
];

export default function About() {
  return (
    <PublicShell>
      <SEO
        title="About StudyRAG and Our Evidence-First AI Learning Approach"
        description="Learn how StudyRAG uses retrieval-augmented generation to help students study from notes, PDFs, textbooks, and research material with better context and less guesswork."
        canonical="/about"
        keywords={[
          'about studyrag',
          'evidence first ai',
          'retrieval augmented generation for education',
          'study with source material',
          'ai learning platform mission',
        ]}
        schema={aboutSchema}
      />

      <section className="stagger flex flex-col gap-2.5">
        <h1 className="title-xl max-w-[720px] text-[clamp(32px,3.8vw,44px)] [text-wrap:balance]">
          AI that stays close to the material you trust.
        </h1>
        <p className="max-w-[520px] text-sm leading-[1.55] text-gray-500">
          StudyRAG is built on a simple idea: students learn better when the answer comes from their own notes, slides and readings, not from generic memory.
        </p>
      </section>

      <section className="grid gap-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
        <div className="flex flex-col gap-3">
          <h2 className="font-wide text-2xl">Why StudyRAG exists</h2>
          <p className="max-w-[520px] text-sm leading-[1.6] text-gray-600">
            Many AI tools are excellent at sounding confident, but academic work and serious study need more than fluency. Learners need answers that stay connected to the notes, readings and documents they are trying to understand.
          </p>
          <p className="max-w-[520px] text-sm leading-[1.6] text-gray-600">
            StudyRAG uses retrieval-augmented generation, so the system finds relevant source context before it responds. The goal is not to replace thinking. It is to give learners a better starting point for understanding, review and recall.
          </p>
        </div>
        <div className="flex flex-col">
          {principles.map((p) => (
            <div key={p.title} className="grid gap-3 border-b border-gray-100 py-3.5 [grid-template-columns:36px_minmax(0,1fr)]">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-gray-100 text-ink">
                <p.icon className="h-4 w-4" />
              </span>
              <div>
                <div className="text-[15px] font-semibold">{p.title}</div>
                <div className="mt-0.5 text-[13px] leading-normal text-gray-500">{p.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="font-wide text-2xl">Who it is for</h2>
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
          {audiences.map((a) => (
            <div key={a.title} className="flex flex-col gap-1.5 rounded-2xl bg-tile p-4">
              <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-white text-sky-700">
                <a.icon className="h-4 w-4" />
              </span>
              <span className="mt-1 text-[15px] font-semibold">{a.title}</span>
              <span className="text-[13px] leading-normal text-gray-500 [text-wrap:pretty]">{a.text}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-5 border-t border-gray-100 pt-6 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        {pillars.map((s) => (
          <div key={s.title}>
            <div className="text-sm font-semibold">{s.title}</div>
            <div className="mt-1 text-[13px] leading-normal text-gray-500">{s.desc}</div>
          </div>
        ))}
      </section>
    </PublicShell>
  );
}
