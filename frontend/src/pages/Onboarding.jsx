import { useState } from 'react';
import { ChevronRight, ChevronLeft, Check, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import useAuthStore from '../store/authStore';
import useSettingsStore from '../store/settingsStore';
import BrandMark from '../components/ui/BrandMark';
import { Spinner } from '../components/ui/kit';

const TEACHING_LEVELS = [
  {
    id: 'dummy',
    label: 'Simple',
    description: 'Like explaining to a friend over coffee',
    example: 'Plants eat sunlight like we eat food: they turn it into energy using their green leaves, kind of like a solar panel!',
  },
  {
    id: 'beginner',
    label: 'Beginner',
    description: 'Clear language with definitions',
    example: 'Photosynthesis is the process by which plants convert sunlight into food. The chlorophyll in leaves absorbs light energy to turn carbon dioxide and water into glucose.',
  },
  {
    id: 'intermediate',
    label: 'Standard',
    description: 'Balanced academic depth',
    example: 'Photosynthesis occurs in two stages: light-dependent reactions in thylakoids produce ATP and NADPH, which then drive the Calvin cycle in the stroma to fix CO₂ into G3P.',
  },
  {
    id: 'advanced',
    label: 'Advanced',
    description: 'Technical with nuances',
    example: 'Photosynthesis converts CO₂ and H₂O into glucose via light-dependent reactions in thylakoid membranes (photosystems I & II, cytochrome b6f) and carbon fixation via RuBisCO in the Calvin cycle.',
  },
];

const SUGGESTED_INTERESTS = [
  'Reading', 'Writing', 'Cooking', 'Photography', 'Music', 'Gaming',
  'Hiking', 'Technology', 'Art', 'Travel', 'Gardening', 'History',
];

const SUGGESTED_CURRICULA = [
  'Medicine', 'Chemistry', 'Computer Science', 'Biology', 'Physics',
  'Mathematics', 'History', 'Literature', 'Art History', 'Philosophy',
  'Psychology', 'Economics',
];

const A11Y_OPTIONS = [
  { id: 'dyslexia', label: 'Dyslexia', description: 'Difficulty reading standard fonts or dense text', enables: ['OpenDyslexic font', 'Bionic reading', 'Reading ruler'] },
  { id: 'adhd', label: 'ADHD', description: 'Difficulty maintaining focus during study sessions', enables: ['Focus mode', 'Break reminders', 'Reduced motion'] },
  { id: 'visual', label: 'Visual Impairment', description: 'Need for higher contrast or larger text', enables: ['High contrast', 'Large text'] },
  { id: 'motor', label: 'Motor Disability', description: 'Difficulty using keyboard or mouse precisely', enables: ['Voice input'] },
];

export default function Onboarding() {
  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState('');
  const [age, setAge] = useState('');
  const [teachingLevel, setTeachingLevel] = useState('intermediate');
  const [interests, setInterests] = useState([]);
  const [customInterest, setCustomInterest] = useState('');
  const [academicFields, setAcademicFields] = useState([]);
  const [customField, setCustomField] = useState('');
  const [accessibilityNeeds, setAccessibilityNeeds] = useState([]);
  const [loading, setLoading] = useState(false);
  const { createProfile, user } = useAuthStore();

  const totalSteps = 6;

  const handleAddTag = (tag, list, setter) => {
    if (!list.includes(tag)) {
      setter([...list, tag]);
    }
  };

  const handleRemoveTag = (tag, list, setter) => {
    setter(list.filter(t => t !== tag));
  };

  const handleCustomKey = (e, val, setVal, list, setter) => {
    if (e.key === 'Enter' && val.trim()) {
      e.preventDefault();
      handleAddTag(val.trim(), list, setter);
      setVal('');
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    try {
      await createProfile({
        displayName: displayName.trim() || null,
        age: age ? parseInt(age) : null,
        teachingLevel,
        interests,
        academicFields,
      });

      // Apply accessibility presets
      const { setSetting } = useSettingsStore.getState();
      const presets = {
        dyslexia: ['a11y_dyslexia_mode', 'a11y_bionic_reading', 'a11y_reading_ruler'],
        adhd: ['a11y_adhd_focus_mode', 'a11y_reduced_motion'],
        visual: ['a11y_high_contrast', 'a11y_large_text'],
        motor: ['a11y_voice_input'],
      };
      for (const need of accessibilityNeeds) {
        for (const key of (presets[need] || [])) {
          setSetting(key, 'true');
        }
      }

      toast.success('Your profile is ready', {
        description: 'Explore StudyRAG with your settings.',
      });
    } catch (err) {
      toast.error('Onboarding incomplete', {
        description: err.message || 'Failed to save profile'
      });
    } finally {
      setLoading(false);
    }
  };

  const handleNext = () => {
    if (step < totalSteps - 1) {
      setStep(step + 1);
    } else {
      handleSubmit();
    }
  };

  const heading = [
    ['What should we call you?', 'Your display name (optional).'],
    ['How old are you?', 'This helps us calibrate content appropriateness.'],
    ['Choose your teaching style', 'How much depth should explanations have?'],
    ['Accessibility (optional)', 'Select any that apply and we will adjust the app for you.'],
    ['Hobbies and interests', 'Helps explanations use analogies from your life.'],
    ['What are you studying? (optional)', 'Subjects you are working on right now.'],
  ][step];

  const choice = (on) => `rounded-xl border p-4 text-left transition-[border-color,background-color,scale] duration-150 active:scale-[0.99] ${on ? 'border-sky-500 bg-sky-50' : 'border-gray-200 bg-white hover:border-sky-300'}`;
  const tagOn = 'inline-flex cursor-pointer items-center gap-1 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 transition-colors duration-150 hover:bg-sky-100';
  const tagOff = 'rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 transition-[background-color,scale] duration-150 hover:bg-gray-200 active:scale-95';

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas p-3">
      <div className="w-full max-w-2xl">
        <div className="mb-4 flex items-center justify-between px-1">
          <span className="flex items-center gap-2 text-ink">
            <BrandMark className="h-6 w-6" />
            <span className="text-[15px] font-bold tracking-[-0.01em]">StudyRAG</span>
          </span>
          <span className="text-xs text-gray-500">{user?.email}</span>
        </div>

        <div className="rounded-sheet bg-white p-6 sm:p-8">
          <div className="mb-6 flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={totalSteps} aria-valuenow={step + 1}>
            {Array.from({ length: totalSteps }).map((_, i) => (
              <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i <= step ? 'bg-sky-500' : 'bg-track'}`} />
            ))}
          </div>

          <div key={step} className="rise">
            <h1 className="title-page">{heading[0]}</h1>
            <p className="mb-6 mt-1.5 text-sm text-gray-500">{heading[1]}</p>

            {step === 0 && (
              <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" className="field h-11 text-sm" autoFocus aria-label="Display name" />
            )}

            {step === 1 && (
              <input type="number" value={age} onChange={(e) => setAge(e.target.value)} placeholder="Your age" min="5" max="120" className="field h-11 text-sm" autoFocus aria-label="Age" />
            )}

            {step === 2 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TEACHING_LEVELS.map((level) => {
                  const on = teachingLevel === level.id;
                  return (
                    <button key={level.id} type="button" onClick={() => setTeachingLevel(level.id)} aria-pressed={on} className={choice(on)}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">{level.label}</span>
                        {on && <Check className="h-4 w-4 text-sky-600" />}
                      </div>
                      <p className="mt-0.5 text-xs text-gray-500">{level.description}</p>
                      <p className="mt-2 rounded-lg bg-white/70 p-2 text-[11px] leading-relaxed text-gray-600">&ldquo;{level.example}&rdquo;</p>
                    </button>
                  );
                })}
              </div>
            )}

            {step === 3 && (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {A11Y_OPTIONS.map((option) => {
                    const on = accessibilityNeeds.includes(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setAccessibilityNeeds(prev => prev.includes(option.id) ? prev.filter(id => id !== option.id) : [...prev, option.id])}
                        className={choice(on)}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">{option.label}</span>
                          {on && <Check className="h-4 w-4 text-sky-600" />}
                        </div>
                        <p className="mt-0.5 text-xs text-gray-500">{option.description}</p>
                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {option.enables.map(tag => <span key={tag} className="chip">{tag}</span>)}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-4 text-center text-[11px] text-gray-400">You can change these later in Settings.</p>
              </>
            )}

            {step === 4 && (
              <>
                {interests.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {interests.map(tag => (
                      <button key={tag} type="button" className={tagOn} onClick={() => handleRemoveTag(tag, interests, setInterests)}>
                        {tag}<X className="ml-0.5 h-3 w-3 opacity-60" />
                      </button>
                    ))}
                  </div>
                )}
                <input type="text" value={customInterest} onChange={(e) => setCustomInterest(e.target.value)} onKeyDown={(e) => handleCustomKey(e, customInterest, setCustomInterest, interests, setInterests)} placeholder="Type a hobby and press Enter" className="field mb-3 h-11 text-sm" autoFocus aria-label="Add a hobby" />
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_INTERESTS.filter(s => !interests.includes(s)).map(tag => (
                    <button key={tag} type="button" onClick={() => handleAddTag(tag, interests, setInterests)} className={tagOff}>+ {tag}</button>
                  ))}
                </div>
              </>
            )}

            {step === 5 && (
              <>
                {academicFields.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {academicFields.map(tag => (
                      <button key={tag} type="button" className={tagOn} onClick={() => handleRemoveTag(tag, academicFields, setAcademicFields)}>
                        {tag}<X className="ml-0.5 h-3 w-3 opacity-60" />
                      </button>
                    ))}
                  </div>
                )}
                <div className="relative mb-3">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input type="text" value={customField} onChange={(e) => setCustomField(e.target.value)} onKeyDown={(e) => handleCustomKey(e, customField, setCustomField, academicFields, setAcademicFields)} placeholder="Enter a subject and press Enter" className="field h-11 pl-10 text-sm" autoFocus aria-label="Add a subject" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_CURRICULA.filter(s => !academicFields.includes(s)).map(tag => (
                    <button key={tag} type="button" onClick={() => handleAddTag(tag, academicFields, setAcademicFields)} className={tagOff}>+ {tag}</button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="mt-8 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(step - 1)}
              disabled={step === 0}
              className="btn btn-soft gap-1 disabled:pointer-events-none disabled:opacity-0"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            <button type="button" onClick={handleNext} disabled={loading} className="btn btn-ink btn-lg min-w-[140px] gap-1.5 active:scale-[0.98]">
              {loading ? (
                <>
                  <Spinner className="h-4 w-4 !border-white/30 !border-t-white" />
                  Saving
                </>
              ) : step < totalSteps - 1 ? (
                <>Next <ChevronRight className="h-4 w-4" /></>
              ) : (
                <>Finish <Check className="h-4 w-4" /></>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
