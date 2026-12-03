import { useState, useEffect, useMemo } from 'react';
import { Play, X, ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import useSettingsStore, { FONT_SCALE_STEPS } from '../store/settingsStore';
import useAuthStore from '../store/authStore';
import { fetchVoices, fetchSpeechAudio } from '../services/ttsService';
import { Skeleton } from '../components/feedback/Skeleton';
import { Segmented, ToggleTrack, Toggle, Spinner } from '../components/ui/kit';
import {
  BOARD_TYPES, BOARD_COLORS, CHALK_COLORS, MARKER_COLORS, PENCIL_SHADES, HANDWRITING_FONTS,
  DEFAULT_THEME, resolveThemeVars, parseThemeSetting,
} from '../lib/boardThemes';

const MotionSpan = motion.span;

const TEACHING_LEVELS = [
  { id: 'dummy', label: 'Simple', description: 'Everyday analogies' },
  { id: 'beginner', label: 'Beginner', description: 'Clear definitions' },
  { id: 'intermediate', label: 'Standard', description: 'Course-level depth' },
  { id: 'advanced', label: 'Advanced', description: 'Technical detail' },
];

const ACADEMIC_FIELDS = {
  'STEM': [
    'Anatomy', 'Biochemistry', 'Pathology', 'Pharmacology',
    'Microbiology', 'Neuroscience', 'Cardiology', 'Chemistry',
    'Computer Science', 'Mathematics', 'Physics',
  ],
  'Humanities & Arts': [
    'World History', 'Literature', 'Art History', 'Philosophy',
    'Psychology', 'Economics', 'Political Science', 'Sociology',
  ],
  'General': [
    'Public Health', 'Nutrition', 'Medical Ethics', 'NCLEX Prep',
  ]
};

const LEARNING_STYLES = [
  { id: 'auto', label: 'Let Sage decide', description: 'Switches format to suit each topic' },
  { id: 'visual', label: 'Visual', description: 'Diagrams, mind maps and charts first' },
  { id: 'auditory', label: 'Listening', description: 'Spoken walkthroughs and audio analogies' },
  { id: 'reading_writing', label: 'Reading', description: 'Structured notes and comparison lists' },
  { id: 'kinesthetic', label: 'Hands-on', description: 'Worked examples and simulations' },
];

const A11Y_TOGGLES = [
  { key: 'dyslexia_mode', label: 'Dyslexia font', desc: 'OpenDyslexic with wider spacing' },
  { key: 'adhd_focus_mode', label: 'Focus mode', desc: 'Hides extras and adds break reminders' },
  { key: 'bionic_reading', label: 'Bionic reading', desc: 'Bolds the start of each word' },
  { key: 'high_contrast', label: 'High contrast', desc: 'Stronger text and borders' },
  { key: 'large_text', label: 'Large text', desc: 'Scales text to 120%' },
  { key: 'reduced_motion', label: 'Reduce motion', desc: 'Turns off animations' },
  { key: 'voice_input', label: 'Voice input', desc: 'Mic button in chat' },
  { key: 'reading_ruler', label: 'Reading ruler', desc: 'A line that follows your cursor' },
  { key: 'text_spacing', label: 'Text spacing', desc: 'WCAG 1.4.12 line and letter spacing' },
  { key: 'focus_enhanced', label: 'Visible focus', desc: 'Thick keyboard focus outlines' },
  { key: 'dark_mode', label: 'Invert colours', desc: 'For light sensitivity' },
  { key: 'desaturate', label: 'Low saturation', desc: 'Softer colours' },
];

const COLORBLIND_MODES = [
  { id: 'none',           label: 'None' },
  { id: 'protanopia',     label: 'Protanopia (red)' },
  { id: 'deuteranopia',   label: 'Deuteranopia (green)' },
  { id: 'tritanopia',     label: 'Tritanopia (blue)' },
  { id: 'achromatopsia',  label: 'Achromatopsia' },
];

const LINE_HEIGHT_OPTIONS = [
  { id: 'default',  label: 'Default' },
  { id: 'relaxed',  label: 'Relaxed (1.9)' },
  { id: 'loose',    label: 'Loose (2.4)' },
];

const WORD_SPACING_OPTIONS = [
  { id: 'default', label: 'Default' },
  { id: 'wide',    label: 'Wide' },
  { id: 'wider',   label: 'Wider' },
];

const CURSOR_SIZE_OPTIONS = [
  { id: 'default', label: 'Default' },
  { id: 'large',   label: 'Large' },
  { id: 'xlarge',  label: 'X-Large' },
];

const RULER_COLORS = [
  { id: '#0ea5e9', label: 'Sky', hex: '#0ea5e9' },
  { id: '#8b5cf6', label: 'Purple', hex: '#8b5cf6' },
  { id: '#10b981', label: 'Green', hex: '#10b981' },
  { id: '#f59e0b', label: 'Amber', hex: '#f59e0b' },
  { id: '#ef4444', label: 'Red', hex: '#ef4444' },
  { id: '#ec4899', label: 'Pink', hex: '#ec4899' },
];

const SECTIONS = [
  ['profile', 'Profile'], ['learning', 'How you learn'], ['voice', 'Tutor voice'],
  ['board', 'Lesson board'], ['a11y', 'Accessibility'],
];

const choice = (on) => (on ? 'border-sky-500 bg-sky-50' : 'border-gray-200 bg-white hover:border-gray-300');

function Section({ id, title, hint, aside, className = 'flex flex-col gap-4', children }) {
  return (
    <section id={id} className="card scroll-mt-4 !rounded-[18px] p-[18px]">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
        </div>
        {aside}
      </div>
      <div className={className}>{children}</div>
    </section>
  );
}

function TagBox({ label, tags, onRemove, accent, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="field-label">{label}</span>
      <div className="flex min-h-[38px] flex-wrap items-center gap-1 rounded-[10px] border border-gray-200 p-1.5 focus-within:border-sky-500">
        {tags.map((tag) => (
          <span key={tag} className={`pop inline-flex items-center gap-1 whitespace-nowrap rounded-full py-[3px] pl-[9px] pr-1.5 text-xs ${accent ? 'bg-sky-50 text-sky-800' : 'bg-gray-100'}`}>
            {tag}
            <button type="button" aria-label={`Remove ${tag}`} onClick={() => onRemove(tag)} className="rounded-full opacity-50 hover:opacity-100">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {children}
      </div>
    </div>
  );
}

function BoardPreview({ themeConfig }) {
  const vars = useMemo(() => resolveThemeVars(themeConfig), [themeConfig]);
  return (
    <div
      className="flex min-h-[200px] flex-col justify-center gap-1.5 rounded-xl border-[6px] px-[22px] py-[18px] transition-colors duration-300"
      style={{ ...vars, backgroundColor: 'var(--board-bg)', borderColor: 'var(--board-border-color)', fontFamily: 'var(--font-family)' }}
    >
      <div className="text-[22px] font-bold" style={{ color: 'var(--heading-color)' }}>Chirality</div>
      <div className="text-base opacity-85" style={{ color: 'var(--text-color)' }}>Not superimposable on its mirror image.</div>
      <div className="text-base" style={{ color: 'var(--highlight-color, var(--text-color))' }}>→ needs a stereocentre</div>
    </div>
  );
}

export default function Settings() {
  const { settings, fetchSettings, setSetting, loaded, voices, setVoices, learningProfile, learningProfileLoaded, fetchLearningProfile, setLearningStyle, applyA11yClasses } = useSettingsStore();
  const { profile, updateProfile } = useAuthStore();

  const [displayName, setDisplayName] = useState('');
  const [age, setAge] = useState('');
  const [teachingLevel, setTeachingLevel] = useState('intermediate');
  const [interests, setInterests] = useState([]);
  const [customInterest, setCustomInterest] = useState('');
  const [academicFields, setAcademicFields] = useState([]);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [previewingId, setPreviewingId] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileDirty, setProfileDirty] = useState(false);
  const [boardTheme, setBoardTheme] = useState(DEFAULT_THEME);

  useEffect(() => {
    if (!loaded) fetchSettings();
    if (!learningProfileLoaded) fetchLearningProfile();
    fetchVoices().then(setVoices).catch(() => { });
  }, []);

  useEffect(() => {
    if (settings.board_theme) setBoardTheme(parseThemeSetting(settings.board_theme));
  }, [settings.board_theme]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setAge(profile.age ? String(profile.age) : '');
      setTeachingLevel(profile.teachingLevel || 'intermediate');
      setInterests(profile.interests || []);
      setAcademicFields(profile.academicFields || []);
      setProfileDirty(false);
    }
  }, [profile]);

  const markDirty = () => setProfileDirty(true);
  const selectedVoiceId = settings.tts_voice_id || 'JBFqnCBsd6RMkjVDRZzb';
  const diagramEnabled = settings.diagram_detection_enabled === 'true';

  const updateBoardTheme = (patch) => {
    const next = { ...boardTheme, ...patch };
    setBoardTheme(next);
    setSetting('board_theme', JSON.stringify(next));
  };

  const handleSelectVoice = async (voiceId) => {
    await setSetting('tts_voice_id', voiceId);
    toast.success('Voice updated');
  };

  const handlePreview = async (voiceId, name) => {
    setPreviewingId(voiceId);
    try {
      const blob = await fetchSpeechAudio(`Hi, I'm ${name}. Ready when you are.`, voiceId);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => { URL.revokeObjectURL(url); setPreviewingId(null); };
      await audio.play();
    } catch {
      setPreviewingId(null);
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateProfile({ displayName, age: parseInt(age), teachingLevel, interests, academicFields });
      setProfileDirty(false);
      toast.success('Profile saved');
    } catch {
      toast.error('Save failed');
    } finally {
      setSavingProfile(false);
    }
  };

  const [activeSection, setActiveSection] = useState('profile');

  useEffect(() => {
    if (!loaded) return undefined;
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActiveSection(e.target.id); }),
      { rootMargin: '-20% 0px -70% 0px' },
    );
    SECTIONS.forEach(([id]) => { const el = document.getElementById(id); if (el) observer.observe(el); });
    return () => observer.disconnect();
  }, [loaded]);

  const addInterest = () => {
    const value = customInterest.trim();
    if (!value || interests.includes(value)) return;
    setInterests([...interests, value]);
    setCustomInterest('');
    markDirty();
  };

  const setA11y = async (key, value) => {
    await setSetting(key, value);
    applyA11yClasses();
  };

  if (!loaded) {
    return (
      <div className="page">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-64 w-full max-w-[760px] !rounded-[18px]" />
        <Skeleton className="h-40 w-full max-w-[760px] !rounded-[18px]" />
      </div>
    );
  }

  const style = settings.learning_style || 'auto';
  const pace = learningProfile?.learningPace || 'balanced';
  const inks = boardTheme.board === 'chalkboard' ? CHALK_COLORS : boardTheme.board === 'whiteboard' ? MARKER_COLORS : PENCIL_SHADES;
  const inkKey = boardTheme.board === 'notebook' ? 'pencilShade' : 'inkColor';
  const inkLabel = boardTheme.board === 'chalkboard' ? 'Chalk' : boardTheme.board === 'whiteboard' ? 'Marker' : 'Pencil';
  const fontPx = parseInt(settings.a11y_font_size_px, 10) || 16;

  return (
    <div className="page !flex-row items-start !gap-7">
      <nav aria-label="Settings sections" className="isolate sticky top-[30px] hidden w-[180px] flex-none flex-col gap-0.5 md:flex">
        <h1 className="title-page mb-3 ml-2.5 !text-2xl">Settings</h1>
        {SECTIONS.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={() => setActiveSection(id)}
            className={`relative rounded-[10px] px-2.5 py-2 text-[13px] hover:text-ink ${activeSection === id ? 'font-semibold text-ink' : 'text-gray-700 hover:bg-gray-50'}`}
          >
            {activeSection === id && <MotionSpan layoutId="settings-pill" className="absolute inset-0 -z-10 rounded-[10px] bg-gray-100" transition={{ type: 'spring', duration: 0.35, bounce: 0.12 }} />}
            <span className="relative">{label}</span>
          </a>
        ))}
      </nav>

      <div className="stagger flex min-w-0 max-w-[760px] flex-1 flex-col gap-3 md:pt-[42px]">
        <h1 className="title-page md:hidden">Settings</h1>

        <Section id="profile" title="Profile" hint="Sage uses this to pitch explanations at the right level.">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-2.5">
            <label className="field-label flex flex-col gap-1.5">Display name
              <input className="field font-normal" value={displayName} onChange={(e) => { setDisplayName(e.target.value); markDirty(); }} />
            </label>
            <label className="field-label flex flex-col gap-1.5">Age
              <input className="field font-normal" type="number" value={age} onChange={(e) => { setAge(e.target.value); markDirty(); }} />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="field-label">Explanation depth</span>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-1.5">
              {TEACHING_LEVELS.map((level) => (
                <button key={level.id} type="button" aria-pressed={teachingLevel === level.id} onClick={() => { setTeachingLevel(level.id); markDirty(); }} className={`rounded-[10px] border px-3 py-2.5 text-left transition-colors ${choice(teachingLevel === level.id)}`}>
                  <span className="block text-[13px] font-semibold">{level.label}</span>
                  <span className="mt-0.5 block text-[11px] text-gray-500">{level.description}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] items-start gap-2.5">
            <TagBox label="Interests" tags={interests} onRemove={(t) => { setInterests(interests.filter((x) => x !== t)); markDirty(); }}>
              <input
                value={customInterest}
                onChange={(e) => setCustomInterest(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addInterest(); } }}
                onBlur={addInterest}
                placeholder="Add…"
                aria-label="Add interest"
                className="min-w-[60px] flex-1 bg-transparent px-1 text-xs outline-none focus-visible:outline-none"
              />
            </TagBox>
            <TagBox label="Courses" accent tags={academicFields} onRemove={(t) => { setAcademicFields(academicFields.filter((x) => x !== t)); markDirty(); }}>
              <button type="button" aria-expanded={fieldsOpen} onClick={() => setFieldsOpen(!fieldsOpen)} className="inline-flex items-center gap-1 px-1 text-xs text-gray-400 hover:text-ink">
                Add<ChevronDown className={`h-3 w-3 transition-transform duration-200 ${fieldsOpen ? 'rotate-180' : ''}`} />
              </button>
            </TagBox>
          </div>

          {fieldsOpen && (
            <div className="pop flex max-h-[240px] origin-top flex-col gap-3 overflow-y-auto rounded-[10px] bg-gray-50 p-3">
              {Object.entries(ACADEMIC_FIELDS).map(([group, list]) => (
                <div key={group} className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-gray-400">{group}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((name) => {
                      const on = academicFields.includes(name);
                      return (
                        <button key={name} type="button" aria-pressed={on} onClick={() => { setAcademicFields(on ? academicFields.filter((x) => x !== name) : [...academicFields, name]); markDirty(); }} className={`h-7 rounded-full border px-3 text-xs transition-colors ${on ? 'border-ink bg-ink text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'}`}>
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button type="button" onClick={handleSaveProfile} disabled={!profileDirty || savingProfile} className="btn btn-ink">
              {savingProfile && <Spinner />}{savingProfile ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </Section>

        <Section
          id="learning"
          title="How you learn"
          hint="Detected from your sessions. Override it if it’s wrong."
          aside={<span className="whitespace-nowrap text-xs text-gray-500">Pace: <b className="capitalize text-ink">{pace}</b></span>}
          className="flex flex-col gap-1"
        >
          {LEARNING_STYLES.map((option) => {
            const on = style === option.id;
            return (
              <button key={option.id} type="button" role="radio" aria-checked={on} onClick={() => { setLearningStyle(option.id); toast.success(`Learning style: ${option.label}`); }} className={`flex items-center gap-3 rounded-[10px] border px-3 py-2.5 text-left transition-colors ${choice(on)}`}>
                <span className={`h-4 w-4 flex-none rounded-full bg-white transition-[border-width] ${on ? 'border-[5px] border-sky-500' : 'border-[1.5px] border-gray-300'}`} />
                <span className="w-[130px] flex-none text-[13px] font-semibold">{option.label}</span>
                <span className="text-xs text-gray-500">{option.description}</span>
              </button>
            );
          })}
        </Section>

        <Section id="voice" title="Tutor voice" hint="Used for Teach me, podcasts and read-aloud." className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-1.5">
          {voices.length === 0 && <p className="text-xs text-gray-500">Voices are unavailable right now.</p>}
          {voices.map((voice) => {
            const on = voice.id === selectedVoiceId;
            const playing = previewingId === voice.id;
            return (
              <div key={voice.id} className={`flex items-center gap-2.5 rounded-[10px] border py-2.5 pl-3 pr-2.5 transition-colors ${choice(on)}`}>
                <button type="button" role="radio" aria-checked={on} onClick={() => handleSelectVoice(voice.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[13px] font-semibold">{voice.name}</span>
                  <span className="block truncate text-[11px] text-gray-500">{voice.description || 'Neutral'}</span>
                </button>
                <button type="button" aria-label={`Preview ${voice.name}`} onClick={() => handlePreview(voice.id, voice.name)} disabled={playing} className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-white shadow-[0_0_0_1px_#E2E8F0] hover:shadow-[0_0_0_1px_#7DD3FC]">
                  {playing ? <Spinner /> : <Play className="ml-0.5 h-2.5 w-2.5" />}
                </button>
              </div>
            );
          })}
        </Section>

        <Section id="board" title="Lesson board" hint="The surface lessons are written on." className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-[18px]">
          <div className="flex flex-col gap-3.5">
            <div className="grid grid-cols-3 gap-1.5">
              {BOARD_TYPES.map((type) => {
                const on = boardTheme.board === type.id;
                const swatch = type.id === 'chalkboard' ? '#1C352D' : type.id === 'whiteboard' ? '#FFFFFF' : '#FEF9E7';
                return (
                  <button key={type.id} type="button" aria-pressed={on} onClick={() => updateBoardTheme({ board: type.id, boardColor: type.id === 'whiteboard' ? 'white' : type.id === 'chalkboard' ? 'green' : 'yellow' })} className={`flex flex-col items-center gap-1.5 rounded-[10px] border px-1.5 pb-2 pt-2.5 transition-colors ${choice(on)}`}>
                    <span className="h-7 w-11 rounded-[5px] shadow-[inset_0_0_0_1px_rgba(11,18,32,0.12)]" style={{ background: swatch }} />
                    <span className="text-xs font-semibold">{type.label}</span>
                  </button>
                );
              })}
            </div>

            {(boardTheme.board === 'chalkboard' || boardTheme.board === 'notebook') && (
              <div className="flex flex-col gap-1.5">
                <span className="field-label">Surface</span>
                <div className="flex gap-2">
                  {BOARD_COLORS[boardTheme.board].map((c) => (
                    <Swatch key={c.id} color={c.hex} title={c.label} on={boardTheme.boardColor === c.id} onClick={() => updateBoardTheme({ boardColor: c.id })} />
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="field-label">{inkLabel}</span>
              <div className="flex flex-wrap gap-2">
                {inks.map((ink) => (
                  <Swatch key={ink.id} color={ink.hex} title={ink.label} on={boardTheme[inkKey] === ink.id} onClick={() => updateBoardTheme({ [inkKey]: ink.id })} />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="field-label">Handwriting</span>
              <div className="grid grid-cols-3 gap-1.5">
                {HANDWRITING_FONTS.map((font) => (
                  <button key={font.id} type="button" aria-pressed={boardTheme.handwriting === font.id} onClick={() => updateBoardTheme({ handwriting: font.id })} className={`h-8 truncate rounded-[10px] border px-2 text-xs transition-colors ${choice(boardTheme.handwriting === font.id)}`} style={{ fontFamily: font.family }}>
                    {font.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 border-t border-gray-100 pt-3">
              <div className="flex-1">
                <div className="text-[13px] font-semibold">Redraw diagrams</div>
                <div className="text-xs text-gray-500">Turn scanned PDF diagrams into editable ones</div>
              </div>
              <Toggle label="Redraw diagrams" checked={diagramEnabled} onChange={async (next) => { await setSetting('diagram_detection_enabled', String(next)); toast.success(next ? 'Diagram redraw on' : 'Diagram redraw off'); }} />
            </div>
          </div>
          <BoardPreview themeConfig={boardTheme} />
        </Section>

        <Section id="a11y" title="Accessibility" hint="Changes apply across the whole app." className="flex flex-col gap-4">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-5">
            {A11Y_TOGGLES.map((toggle) => {
              const on = settings[`a11y_${toggle.key}`] === 'true';
              return (
                <button
                  key={toggle.key}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  onClick={async () => { await setA11y(`a11y_${toggle.key}`, on ? 'false' : 'true'); toast.success(`${toggle.label} ${on ? 'off' : 'on'}`); }}
                  className="flex items-center gap-3 border-b border-gray-100 py-2.5 text-left active:!scale-100"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold">{toggle.label}</span>
                    <span className="mt-px block text-xs text-gray-500">{toggle.desc}</span>
                  </span>
                  <ToggleTrack on={on} />
                </button>
              );
            })}
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="field-label">Base font size: {fontPx}px</span>
            <input
              type="range"
              min={0}
              max={FONT_SCALE_STEPS.length - 1}
              step={1}
              value={Math.max(0, FONT_SCALE_STEPS.indexOf(fontPx))}
              onChange={(e) => setA11y('a11y_font_size_px', String(FONT_SCALE_STEPS[e.target.value]))}
              className="w-full accent-sky-500"
            />
          </label>

          {[
            ['Line height', 'a11y_line_height', LINE_HEIGHT_OPTIONS, 'default'],
            ['Word spacing', 'a11y_word_spacing', WORD_SPACING_OPTIONS, 'default'],
            ['Cursor size', 'a11y_cursor_size', CURSOR_SIZE_OPTIONS, 'default'],
            ['Colour-blind filter', 'a11y_colorblind_mode', COLORBLIND_MODES, 'none'],
          ].map(([label, key, options, fallback]) => (
            <div key={key} className="flex flex-wrap items-center justify-between gap-2">
              <span className="field-label">{label}</span>
              <Segmented size="sm" value={settings[key] || fallback} onChange={(v) => setA11y(key, v)} options={options.map((o) => [o.id, o.label])} />
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="field-label">Reading ruler colour</span>
            <div className="flex gap-2">
              {RULER_COLORS.map((c) => (
                <Swatch key={c.id} color={c.hex} title={c.label} on={(settings.a11y_ruler_color || '#0ea5e9') === c.id} onClick={() => setA11y('a11y_ruler_color', c.id)} />
              ))}
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Swatch({ color, title, on, onClick }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={on}
      onClick={onClick}
      className="h-[26px] w-[26px] rounded-full transition-shadow"
      style={{ background: color, boxShadow: on ? '0 0 0 2px #FFFFFF, 0 0 0 4px #0EA5E9' : 'inset 0 0 0 1px rgba(11,18,32,0.15)' }}
    />
  );
}
