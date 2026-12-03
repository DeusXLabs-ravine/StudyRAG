import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, Search, Atom, Beaker, Cpu, Flame, Box, LayoutGrid } from 'lucide-react';
import { useSubscription } from '../hooks/useSubscription';
import LockedPage from '../components/paywall/LockedPage';
import { Spinner } from '../components/ui/kit';
import SimulationCard from '../components/simulation/SimulationCard';
import SimulationViewer from '../components/simulation/SimulationViewer';
import PhysicsLab3D from '../components/simulation/PhysicsLab3D';
import { getAllSimulations, getSimulation, CATEGORIES } from '../components/simulation/engines/registry';

const MotionDiv = motion.div;
const MotionButton = motion.button;

const LAB_SECTIONS = [
  {
    id: 'physics',
    title: 'Physics Lab',
    description: 'Mechanics, waves, electromagnetism, and thermodynamics simulations.',
    icon: Atom,
    
    available: true,
  },
  {
    id: 'chemistry',
    title: 'Chemistry Lab',
    description: 'Molecular structures, reactions, and equilibrium visualizations.',
    icon: Beaker,
    
    available: false,
  },
  {
    id: 'engineering',
    title: 'Engineering Lab',
    description: 'Circuit design, signal processing, and control systems.',
    icon: Cpu,
    
    available: false,
  },
  {
    id: 'thermodynamics',
    title: 'Thermo Lab',
    description: 'Heat engines, entropy, and phase diagrams.',
    icon: Flame,
    
    available: false,
  },
];

export default function Simulations() {
  const { canUseSimulations } = useSubscription();
  const [searchParams, setSearchParams] = useSearchParams();
  const simId = searchParams.get('sim');
  const labSection = searchParams.get('lab');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [engineModule, setEngineModule] = useState(null);
  const [loadingEngine, setLoadingEngine] = useState(false);
  const [viewMode, setViewMode] = useState('3d'); // '3d' or '2d'

  useEffect(() => {
    if (!simId) {
      setEngineModule(null);
      return;
    }
    const sim = getSimulation(simId);
    if (!sim) return;

    setLoadingEngine(true);
    sim.loadEngine().then(mod => {
      setEngineModule(mod);
      setLoadingEngine(false);
    }).catch(() => setLoadingEngine(false));
  }, [simId]);

  const allSims = useMemo(() => getAllSimulations(), []);

  const filtered = useMemo(() => {
    let list = allSims;
    if (category !== 'all') list = list.filter(s => s.category === category);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    return list;
  }, [allSims, category, search]);

  const simInfo = simId ? getSimulation(simId) : null;

  const initialParams = useMemo(() => {
    const p = {};
    for (const [key, value] of searchParams.entries()) {
      if (key !== 'sim' && key !== 'lab') {
        const num = parseFloat(value);
        p[key] = isNaN(num) ? value : num;
      }
    }
    return p;
  }, [searchParams]);

  if (!canUseSimulations) {
    return (
      <LockedPage
        icon={Atom}
        title="Physics Lab"
        description="Run interactive simulations, explore mechanics, waves, and electromagnetism. Upgrade to Pro to unlock the lab."
        tier="Pro"
      />
    );
  }

  // Simulation viewer mode
  if (simId) {
    return (
      <div className="page max-w-[1600px] gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSearchParams({ lab: 'physics' })}
            className="btn btn-soft btn-icon"
            title="Back to the lab"
            aria-label="Back to the lab"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h1 className="title-section">{simInfo?.title}</h1>
        </div>

        {loadingEngine ? (
          <div className="flex h-[480px] flex-col items-center justify-center gap-3 rounded-2xl border border-line">
            <Spinner className="h-6 w-6" />
            <div className="text-xs text-gray-500">Loading simulation</div>
          </div>
        ) : (
          <SimulationViewer engineModule={engineModule} initialParams={initialParams} />
        )}
      </div>
    );
  }

  // Physics lab catalog
  if (labSection === 'physics') {
    return (
      <div className="page max-w-7xl stagger">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => setSearchParams({})} className="btn btn-soft btn-sm">
            <ArrowLeft className="h-3.5 w-3.5" /> All labs
          </button>
          <div className="flex gap-1 rounded-full bg-gray-100 p-1">
            {[{ key: '3d', Ico: Box, label: '3D view' }, { key: '2d', Ico: LayoutGrid, label: 'Grid' }].map(({ key, Ico, label }) => (
              <button
                key={key}
                onClick={() => setViewMode(key)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-[background-color,color,scale] duration-150 active:scale-[0.97] ${viewMode === key ? 'bg-ink text-white' : 'text-gray-500 hover:text-ink'}`}
              >
                <Ico className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-xl">
            <h1 className="title-page">Physics Lab</h1>
            <p className="mt-1.5 text-sm text-gray-500">
              Mechanics, waves and electromagnetism. Open a simulation, change its settings and watch what happens.
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative sm:w-56">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search simulations"
                aria-label="Search simulations"
                className="field w-full pl-10"
              />
            </div>
            <div className="flex min-w-0 max-w-full gap-1 overflow-x-auto rounded-full bg-gray-100 p-1">
              {CATEGORIES.map(c => (
                <button
                  key={c.key}
                  onClick={() => setCategory(c.key)}
                  className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-[background-color,color,scale] duration-150 active:scale-[0.97] ${category === c.key ? 'bg-ink text-white' : 'text-gray-500 hover:text-ink'}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {viewMode === '3d' && !search.trim() && category === 'all' ? (
            <MotionDiv
              key="3d-view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
            >
              <PhysicsLab3D simulations={allSims} onSelect={(id) => setSearchParams({ sim: id })} />
            </MotionDiv>
          ) : (
            <MotionDiv
              key="2d-view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
            >
              <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filtered.map((sim) => (
                  <SimulationCard
                    key={sim.id}
                    simulation={sim}
                    onClick={() => setSearchParams({ sim: sim.id })}
                  />
                ))}
              </div>

              {filtered.length === 0 && (
                <div className="rounded-2xl border border-dashed border-gray-300 px-5 py-16 text-center">
                  <div className="text-[15px] font-semibold">No simulations found</div>
                  <p className="mt-1 text-[13px] text-gray-500">Try a different search or category.</p>
                </div>
              )}
            </MotionDiv>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Lab landing page
  return (
    <div className="page max-w-3xl stagger">
      <div>
        <h1 className="title-page">Lab</h1>
        <p className="mt-1.5 max-w-md text-sm text-gray-500">
          Interactive simulations you can run and change. Pick a lab to start.
        </p>
      </div>

      <div className="stagger grid grid-cols-1 gap-2 sm:grid-cols-2">
        {LAB_SECTIONS.map((lab) => {
          const Icon = lab.icon;
          return (
            <button
              key={lab.id}
              onClick={() => lab.available && setSearchParams({ lab: lab.id })}
              disabled={!lab.available}
              className={`group flex w-full flex-col gap-3 rounded-2xl p-5 text-left transition-[background-color,scale] duration-150 ${lab.available
                ? 'bg-tile hover:bg-[#EBEFF4] active:scale-[0.98]'
                : 'cursor-not-allowed border border-line opacity-60'}`}
            >
              <span className="flex items-center justify-between">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-sky-700">
                  <Icon className="h-5 w-5" />
                </span>
                {!lab.available && <span className="chip">Coming soon</span>}
              </span>
              <span>
                <span className="block text-base font-semibold">{lab.title}</span>
                <span className="mt-1 block text-[13px] leading-normal text-gray-500">{lab.description}</span>
              </span>
              {lab.available && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                  Open lab
                  <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
