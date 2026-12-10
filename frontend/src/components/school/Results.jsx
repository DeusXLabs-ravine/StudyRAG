import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Spinner, EmptyBlock } from '../ui/kit';
import { listDepartments, listBanks, departmentResults } from '../../services/schoolService';

export default function Results() {
  const [departments, setDepartments] = useState([]);
  const [banks, setBanks] = useState([]);
  const [deptId, setDeptId] = useState('');
  const [bankId, setBankId] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([listDepartments(), listBanks()])
      .then(([d, b]) => { setDepartments(d); setBanks(b.filter((x) => x.status === 'approved')); if (d[0]) setDeptId(d[0].id); })
      .catch((e) => toast.error(e.message));
  }, []);

  useEffect(() => {
    if (!deptId) return;
    setLoading(true);
    departmentResults(deptId, bankId || undefined).then(setData).catch((e) => { toast.error(e.message); setData(null); }).finally(() => setLoading(false));
  }, [deptId, bankId]);

  const dept = departments.find((d) => d.id === deptId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <select className="field max-w-[220px]" value={deptId} onChange={(e) => setDeptId(e.target.value)} aria-label="Department">
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="field max-w-[260px]" value={bankId} onChange={(e) => setBankId(e.target.value)} aria-label="Question bank">
          <option value="">All banks</option>
          {banks.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select>
        <button className="btn btn-primary" onClick={() => window.print()} disabled={!data}>Print report</button>
      </div>

      {loading ? <Spinner className="h-5 w-5" /> : !data ? (
        <EmptyBlock title="No department selected" body="Create a department and add students first." />
      ) : (
        <div className="flex flex-col gap-6">
          <div>
            <h2 className="text-[18px] font-semibold">{dept?.name} results</h2>
            <p className="text-[13px] text-gray-600">
              {data.summary.attempted} of {data.summary.students} students attempted
              {data.summary.average !== null && <> · class average {data.summary.average}%</>}
              <span className="hidden print:inline"> · printed {new Date().toLocaleDateString()}</span>
            </p>
          </div>

          <section>
            <h3 className="text-[14px] font-semibold">Needs attention</h3>
            {data.interventions.length === 0 ? <p className="text-[13px] text-gray-500">Everyone who attempted is at or above 50%.</p> : (
              <ul className="mt-1 text-[13px]">{data.interventions.map((i) => <li key={i.userId}>{i.name}: {i.reason}</li>)}</ul>
            )}
          </section>

          <section>
            <h3 className="text-[14px] font-semibold">Topics, weakest first</h3>
            <table className="mt-1 w-full text-left text-[13px]">
              <thead><tr className="text-gray-500"><th className="py-1">Topic</th><th>Mastery</th><th>Answers</th></tr></thead>
              <tbody>{data.topics.map((t) => <tr key={t.topic} className="border-t border-gray-100"><td className="py-1">{t.topic}</td><td>{t.mastery}%</td><td>{t.right}/{t.total}</td></tr>)}</tbody>
            </table>
          </section>

          <section>
            <h3 className="text-[14px] font-semibold">Students</h3>
            <table className="mt-1 w-full text-left text-[13px]">
              <thead><tr className="text-gray-500"><th className="py-1">Name</th><th>Attempts</th><th>Average</th><th>Latest</th></tr></thead>
              <tbody>{data.students.map((s) => (
                <tr key={s.userId} className="border-t border-gray-100">
                  <td className="py-1">{s.name}</td><td>{s.attempts}</td><td>{s.average ?? '–'}{s.average !== null && '%'}</td><td>{s.latest ?? '–'}{s.latest !== null && '%'}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}
