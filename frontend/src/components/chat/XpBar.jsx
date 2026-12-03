import { useEffect } from 'react';
import useGameStore from '../../store/gameStore';
import { Progress } from '../ui/kit';

export default function XpBar() {
  const { stats, fetchStats } = useGameStore();

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (!stats) return null;

  const { totalXP, level, progressToNextLevel, currentStreak, dailyXPGoal, dailyXPEarned } = stats;

  return (
    <div className="flex flex-col gap-1.5 rounded-[10px] bg-white px-2.5 py-2.5 shadow-[0_0_0_1px_#E6EAF0]">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold">Level {level}</span>
        <span className="tabular-nums text-gray-500">{totalXP} XP</span>
      </div>
      <Progress value={progressToNextLevel} />
      <div className="flex justify-between text-[11px] text-gray-400">
        <span>{currentStreak} day streak</span>
        <span title="Daily XP goal">{dailyXPEarned}/{dailyXPGoal || 20} today</span>
      </div>
    </div>
  );
}
