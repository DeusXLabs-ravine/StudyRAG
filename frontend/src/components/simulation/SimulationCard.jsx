export default function SimulationCard({ simulation, onClick }) {
  return (
    <button
      onClick={onClick}
      className="group flex w-full flex-col overflow-hidden rounded-2xl bg-tile text-left transition-[background-color,scale] duration-150 hover:bg-[#EBEFF4] active:scale-[0.98]"
    >
      <div className="relative h-40 overflow-hidden">
        <img
          src={simulation.image}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
        <span className="chip absolute right-3 top-3 bg-white/95 capitalize">{simulation.difficulty}</span>
      </div>

      <div className="flex flex-col gap-1.5 p-4">
        <h3 className="text-[15px] font-semibold">{simulation.title}</h3>
        <p className="line-clamp-2 text-[13px] leading-normal text-gray-500">{simulation.description}</p>
        {simulation.tags?.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {simulation.tags.slice(0, 2).map(tag => (
              <span key={tag} className="chip bg-white">{tag}</span>
            ))}
          </div>
        )}
      </div>
    </button>
  );
}
