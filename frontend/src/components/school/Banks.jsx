import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Spinner, EmptyBlock } from '../ui/kit';
import {
  listBanks, createBank, getBank, updateBank, addBankItems, flagItem, deleteItem, submitBank, approveBank, retireBank, assignBank, listDepartments,
} from '../../services/schoolService';

const STATUS = { draft: 'Draft', in_review: 'In review', approved: 'Approved', retired: 'Retired' };

function BankDetail({ id, departments, onBack }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [attest, setAttest] = useState(false);
  const [assignTo, setAssignTo] = useState('');
  const [q, setQ] = useState({ question: '', options: '', correct: '', topic: '' });
  const [limit, setLimit] = useState('');

  const load = useCallback(async () => {
    try { setData(await getBank(id)); } catch (e) { toast.error(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (data) setLimit(data.bank.time_limit_minutes ? String(data.bank.time_limit_minutes) : ''); }, [data]);

  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); await load(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (!data) return <Spinner className="h-5 w-5" />;
  const { bank, items } = data;
  const editable = bank.status === 'draft' || bank.status === 'in_review';

  const addQuestion = (e) => {
    e.preventDefault();
    const options = q.options.split('\n').map((s) => s.trim()).filter(Boolean);
    const question = { question: q.question.trim(), correct: q.correct.trim(), topic: q.topic.trim() || null, type: options.length ? 'mcq' : 'short' };
    if (options.length) question.options = options;
    run(async () => { await addBankItems(id, [{ question }]); setQ({ question: '', options: '', correct: '', topic: '' }); });
  };

  return (
    <div className="flex flex-col gap-5">
      <button className="btn btn-outline btn-sm self-start" onClick={onBack}>Back to banks</button>
      <div>
        <h2 className="text-[18px] font-semibold">{bank.title} <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px]">{STATUS[bank.status]}</span></h2>
        <p className="text-[12px] text-gray-500">Source: {bank.source_provenance || 'not set'}</p>
      </div>

      <ol className="flex flex-col gap-2">
        {items.map((it, i) => (
          <li key={it.id} className={`rounded-xl border p-3 text-[13px] ${it.flagged_verbatim ? 'border-rose-300 bg-rose-50' : 'border-gray-200'}`}>
            <div className="font-semibold">{i + 1}. {it.question.question}</div>
            {it.question.options && <div className="text-gray-600">Options: {it.question.options.join(' | ')}</div>}
            <div className="text-gray-600">Answer: {it.question.correct}{it.topic ? ` · ${it.topic}` : ''}</div>
            {editable && (
              <div className="mt-2 flex gap-2">
                <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => flagItem(it.id, !it.flagged_verbatim))}>
                  {it.flagged_verbatim ? 'Clear verbatim flag' : 'Flag as copied'}
                </button>
                <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => deleteItem(it.id))}>Delete</button>
              </div>
            )}
          </li>
        ))}
        {items.length === 0 && <EmptyBlock title="No questions yet" body="Add your own original questions below." />}
      </ol>

      {editable && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 p-4">
          <label htmlFor="bank-limit" className="text-[14px] font-semibold">Time limit (minutes)</label>
          <input id="bank-limit" className="field max-w-[120px]" inputMode="numeric" placeholder="Untimed" value={limit} onChange={(e) => setLimit(e.target.value)} />
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => run(() => updateBank(id, limit.trim() === '' ? null : limit.trim()), 'Time limit saved')}>Save</button>
          <span className="text-[12px] text-gray-500">The countdown uses the server clock. Late answers are still graded and flagged.</span>
        </div>
      )}

      {editable && (
        <form onSubmit={addQuestion} className="rounded-2xl border border-gray-200 p-4">
          <div className="text-[14px] font-semibold">Add a question</div>
          <p className="mt-1 text-[12px] text-gray-500">Write original questions. Do not paste past-paper or textbook text.</p>
          <textarea className="field mt-3" placeholder="Question" value={q.question} onChange={(e) => setQ({ ...q, question: e.target.value })} required />
          <textarea className="field mt-2" placeholder={'Options, one per line (leave empty for a short answer)'} value={q.options} onChange={(e) => setQ({ ...q, options: e.target.value })} />
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <input className="field" placeholder="Correct answer (must match an option)" value={q.correct} onChange={(e) => setQ({ ...q, correct: e.target.value })} required />
            <input className="field" placeholder="Topic" value={q.topic} onChange={(e) => setQ({ ...q, topic: e.target.value })} />
          </div>
          <button className="btn btn-primary mt-3" disabled={busy}>Add question</button>
        </form>
      )}

      <div className="rounded-2xl border border-gray-200 p-4">
        <div className="text-[14px] font-semibold">Review and release</div>
        {bank.status === 'draft' && <button className="btn btn-primary mt-3" disabled={busy || items.length === 0} onClick={() => run(() => submitBank(id), 'Submitted for review')}>Submit for review</button>}
        {bank.status === 'in_review' && (
          <div className="mt-3 flex flex-col gap-2">
            <label className="flex items-start gap-2 text-[13px]">
              <input type="checkbox" className="mt-0.5" checked={attest} onChange={(e) => setAttest(e.target.checked)} />
              I wrote or reviewed every question. They are original and contain no verbatim exam-board or textbook content. My name is recorded as approver.
            </label>
            <button className="btn btn-primary self-start" disabled={busy || !attest} onClick={() => run(() => approveBank(id, true), 'Approved')}>Approve bank</button>
          </div>
        )}
        {bank.status === 'approved' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select className="field max-w-[220px]" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} aria-label="Assign to department">
              <option value="">Assign to department…</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button className="btn btn-primary" disabled={busy || !assignTo} onClick={() => run(() => assignBank(id, assignTo), 'Assigned')}>Assign</button>
            <button className="btn btn-outline" disabled={busy} onClick={() => run(() => retireBank(id), 'Retired')}>Retire</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Banks() {
  const [banks, setBanks] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState({ title: '', subject: '', provenance: '', departmentId: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setBanks(await listBanks()); setDepartments(await listDepartments()); } catch (e) { toast.error(e.message); setBanks([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (openId) return <BankDetail id={openId} departments={departments} onBack={() => { setOpenId(null); load(); }} />;

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const b = await createBank({ ...form, departmentId: form.departmentId || null });
      setForm({ title: '', subject: '', provenance: '', departmentId: '' });
      setOpenId(b.id);
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={create} className="rounded-2xl border border-gray-200 p-4">
        <div className="text-[14px] font-semibold">New question bank</div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input className="field" placeholder="Title (e.g. IGCSE Physics mock 1)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <input className="field" placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          <input className="field sm:col-span-2" placeholder="Source: who wrote these questions? (required to approve)" value={form.provenance} onChange={(e) => setForm({ ...form, provenance: e.target.value })} />
          <select className="field" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} aria-label="Department">
            <option value="">No department</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <button className="btn btn-primary mt-3" disabled={busy}>Create bank</button>
      </form>

      {banks === null ? <Spinner className="h-5 w-5" /> : banks.length === 0 ? (
        <EmptyBlock title="No banks yet" body="Create a bank, add original questions, then review and approve it." />
      ) : (
        <ul className="flex flex-col gap-2">
          {banks.map((b) => (
            <li key={b.id} className="flex items-center justify-between rounded-2xl border border-gray-200 p-4">
              <div>
                <div className="text-[14px] font-semibold">{b.title}</div>
                <div className="text-[12px] text-gray-500">{STATUS[b.status]}{b.subject ? ` · ${b.subject}` : ''}</div>
              </div>
              <button className="btn btn-outline" onClick={() => setOpenId(b.id)}>Open</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
