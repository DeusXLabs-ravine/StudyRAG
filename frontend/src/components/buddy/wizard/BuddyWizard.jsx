import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Spinner } from '../../ui/kit';
import useBuddyStore from '../../../store/buddyStore';
import StepPreset from './StepPreset';
import StepNameVoice from './StepNameVoice';
import StepPersonality from './StepPersonality';
import StepRelationship from './StepRelationship';
import StepInterests from './StepInterests';
import StepStudyStyle from './StepStudyStyle';
import StepReview from './StepReview';
import BuddyOrb from '../BuddyOrb';

const MotionDiv = motion.div;

const STEPS = [
  { id: 'preset',        title: 'Pick a starting vibe',  render: StepPreset },
  { id: 'name',          title: 'Name and voice',        render: StepNameVoice },
  { id: 'personality',   title: 'Personality',           render: StepPersonality },
  { id: 'relationship',  title: 'How do you know them?', render: StepRelationship },
  { id: 'interests',     title: 'What are they into?',   render: StepInterests },
  { id: 'style',         title: 'Study style',           render: StepStudyStyle },
  { id: 'review',        title: 'Meet your buddy',       render: StepReview },
];

const EMPTY_DRAFT = {
  presetKey: null,
  name: '',
  pronouns: 'they/them',
  voice_id: 'warm-mid',
  personality: { energy: 'medium', humor: 'neutral', formality: 'balanced', confidence: 'balanced' },
  relationship_mode: 'new_friend',
  interests: [],
  field_affinities: [],
  study_style: '',
};

export default function BuddyWizard({ initialProfile = null, onDone, onCancel }) {
  const isEdit = Boolean(initialProfile);
  const [stepIdx, setStepIdx] = useState(0);
  const [draft, setDraft] = useState(() => {
    if (!initialProfile) return EMPTY_DRAFT;
    return {
      presetKey: null,
      name: initialProfile.name || '',
      pronouns: initialProfile.pronouns || 'they/them',
      voice_id: initialProfile.voice_id || 'warm-mid',
      personality: {
        energy: initialProfile.personality?.energy || 'medium',
        humor: initialProfile.personality?.humor || 'neutral',
        formality: initialProfile.personality?.formality || 'balanced',
        confidence: initialProfile.personality?.confidence || 'balanced',
      },
      relationship_mode: initialProfile.relationship_mode || 'new_friend',
      interests: initialProfile.interests || [],
      field_affinities: initialProfile.field_affinities || [],
      study_style: initialProfile.study_style || '',
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const createProfile = useBuddyStore(s => s.createProfile);
  const updateProfile = useBuddyStore(s => s.updateProfile);
  const loadCatalog = useBuddyStore(s => s.loadCatalog);

  useMemo(() => { loadCatalog(); return null; }, [loadCatalog]);

  const step = STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === STEPS.length - 1;

  const patch = (p) => setDraft(d => ({ ...d, ...p }));

  const canAdvance = useMemo(() => {
    switch (step.id) {
      case 'name': return !!draft.name.trim();
      default: return true;
    }
  }, [step.id, draft.name]);

  const handleNext = () => {
    if (!canAdvance) return;
    setStepIdx(i => Math.min(i + 1, STEPS.length - 1));
  };
  const handleBack = () => setStepIdx(i => Math.max(i - 1, 0));

  const handleFinish = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: draft.name.trim(),
        pronouns: draft.pronouns,
        voice_id: draft.voice_id,
        personality: draft.personality,
        relationship_mode: draft.relationship_mode,
        interests: draft.interests,
        field_affinities: draft.field_affinities,
        study_style: draft.study_style,
      };
      if (isEdit) {
        await updateProfile(payload);
      } else {
        await createProfile({ ...payload, presetKey: draft.presetKey || undefined });
      }
      onDone?.();
    } catch (e) {
      setError(e?.message || 'Could not save your buddy. Try again?');
    } finally {
      setSaving(false);
    }
  };

  const StepBody = step.render;

  return (
    <div className="page flex-1">
      <header className="flex items-center gap-3">
        <button
          type="button"
          onClick={isFirst ? (onCancel || (() => {})) : handleBack}
          className="btn btn-soft btn-sm gap-1.5"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isFirst ? 'Cancel' : 'Back'}
        </button>
        <div className="flex-1" />
        <span className="text-xs font-semibold tabular-nums text-gray-500">
          {isEdit ? 'Edit buddy' : 'New buddy'} · {stepIdx + 1} of {STEPS.length}
        </span>
      </header>
      <div className="bar -mt-3">
        <span style={{ scale: `${(stepIdx + 1) / STEPS.length} 1` }} />
      </div>

      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
        <div className="flex items-center gap-4">
          <BuddyOrb size={72} status="idle" />
          <h1 className="title-page">{step.title}</h1>
        </div>

        <AnimatePresence mode="wait">
          <MotionDiv
            key={step.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="mt-6 rounded-2xl border border-line bg-white p-5 sm:p-6"
          >
            <StepBody draft={draft} patch={patch} />
          </MotionDiv>
        </AnimatePresence>

        {error && (
          <div role="alert" className="mt-4 rounded-xl bg-[#FEF3F2] px-3.5 py-2.5 text-[13px] text-[#B42318]">
            {error}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-3 pt-6">
          <span className="text-[11px] text-gray-400">You can change any of this later.</span>
          {isLast ? (
            <button
              type="button"
              onClick={handleFinish}
              disabled={saving || !draft.name.trim()}
              className="btn btn-ink btn-lg gap-2 active:scale-[0.98]"
            >
              {saving ? <Spinner className="h-4 w-4 !border-white/30 !border-t-white" /> : <Check className="h-4 w-4" />}
              {isEdit ? 'Save changes' : 'Finish setup'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNext}
              disabled={!canAdvance}
              className="btn btn-ink btn-lg gap-2 active:scale-[0.98]"
            >
              Next
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
