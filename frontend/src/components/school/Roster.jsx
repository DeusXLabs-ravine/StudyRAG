import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Spinner, EmptyBlock } from '../ui/kit';
import {
  listDepartments, createDepartment, listStudents, createStudent, importStudents, resetPin, setStudentActive,
} from '../../services/schoolService';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Printable sheet of usernames and one-time PINs. PINs are shown once, so this
// is the only moment a teacher can hand them out.
export function printCredentials(students, schoolLabel = '') {
  const w = window.open('', '_blank');
  if (!w) { toast.error('Allow pop-ups to print the sheet'); return; }
  const rows = students.map((s) => `<tr><td>${esc(s.displayName || s.name)}</td><td>${esc(s.username)}</td><td>${esc(s.pin)}</td></tr>`).join('');
  w.document.write(`<html><head><title>Student sign-in sheet</title><style>body{font-family:sans-serif;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:8px;text-align:left}h1{font-size:18px}p{font-size:12px;color:#555}</style></head><body><h1>Student sign-in sheet ${esc(schoolLabel)}</h1><p>Sign in at the school page with the school code, username and PIN. Keep this sheet private and hand each student their own line only.</p><table><tr><th>Name</th><th>Username</th><th>PIN</th></tr>${rows}</table></body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

export default function Roster() {
  const [departments, setDepartments] = useState([]);
  const [deptId, setDeptId] = useState('');
  const [students, setStudents] = useState(null);
  const [name, setName] = useState('');
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState(null);
  const [fresh, setFresh] = useState([]); // newly created, with PINs
  const [busy, setBusy] = useState(false);
  const [newDept, setNewDept] = useState('');

  const load = useCallback(async () => {
    try {
      setDepartments(await listDepartments());
      setStudents(await listStudents(deptId || undefined));
    } catch (e) { toast.error(e.message); setStudents([]); }
  }, [deptId]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const add = (e) => {
    e.preventDefault();
    run(async () => {
      const s = await createStudent(name.trim(), deptId || null);
      setFresh((f) => [s, ...f]);
      setName('');
      await load();
    });
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (f) { setCsv(await f.text()); setPreview(null); }
  };

  const doPreview = () => run(async () => setPreview(await importStudents(csv, { departmentId: deptId || null, dryRun: true })));
  const doImport = () => run(async () => {
    const r = await importStudents(csv, { departmentId: deptId || null, dryRun: false });
    setFresh((f) => [...r.students, ...f]);
    setPreview(null); setCsv('');
    toast.success(`${r.count} students created`);
    await load();
  });

  const reset = (s) => run(async () => {
    const { pin } = await resetPin(s.userId);
    setFresh((f) => [{ name: s.name, username: s.username, pin }, ...f]);
    toast.success('New PIN created. Print the sheet to hand it out.');
    await load();
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <select className="field max-w-[220px]" value={deptId} onChange={(e) => setDeptId(e.target.value)} aria-label="Department">
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await createDepartment(newDept.trim()); setNewDept(''); await load(); }); }}>
          <input className="field" placeholder="New department" value={newDept} onChange={(e) => setNewDept(e.target.value)} />
          <button className="btn btn-outline" disabled={busy || !newDept.trim()}>Add</button>
        </form>
      </div>

      {fresh.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="text-[14px] font-semibold">New sign-in details ({fresh.length})</div>
          <p className="mt-1 text-[13px] text-gray-600">PINs are shown once. Print the sheet now and hand each student their own line.</p>
          <ul className="mt-2 text-[13px]">{fresh.slice(0, 8).map((s, i) => <li key={i}>{s.displayName || s.name} · {s.username} · <b>{s.pin}</b></li>)}</ul>
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary" onClick={() => printCredentials(fresh)}>Print sheet</button>
            <button className="btn btn-outline" onClick={() => setFresh([])}>Done, clear</button>
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <form onSubmit={add} className="rounded-2xl border border-gray-200 p-4">
          <div className="text-[14px] font-semibold">Add one student</div>
          <p className="mt-1 text-[12px] text-gray-500">Name only. No phone, address or date of birth is needed.</p>
          <input className="field mt-3" placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} required />
          <button className="btn btn-primary mt-3" disabled={busy || !name.trim()}>Create student</button>
        </form>
        <div className="rounded-2xl border border-gray-200 p-4">
          <div className="text-[14px] font-semibold">Import a class (CSV)</div>
          <p className="mt-1 text-[12px] text-gray-500">Columns: name, and optionally class (a department name). Anything else is rejected.</p>
          <input type="file" accept=".csv,text/csv" className="mt-3 text-[13px]" onChange={onFile} />
          <textarea className="field mt-2 h-24" placeholder={'name,class\nAda Okafor,Physics'} value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); }} />
          <div className="mt-2 flex gap-2">
            <button className="btn btn-outline" disabled={busy || !csv.trim()} onClick={doPreview}>Preview</button>
            <button className="btn btn-primary" disabled={busy || !preview} onClick={doImport}>Create {preview ? preview.count : ''} students</button>
          </div>
          {preview && (
            <div className="mt-2 text-[12px] text-gray-600">
              {preview.count} students ready.{preview.unknownGroups?.length > 0 && <> Unknown class names (will use the selected department): {preview.unknownGroups.join(', ')}.</>}
            </div>
          )}
        </div>
      </div>

      {students === null ? <Spinner className="h-5 w-5" /> : students.length === 0 ? (
        <EmptyBlock title="No students yet" body="Add a student or import a class list." />
      ) : (
        <table className="w-full text-left text-[13px]">
          <thead><tr className="text-gray-500"><th className="py-2">Name</th><th>Username</th><th>Status</th><th /></tr></thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.userId} className="border-t border-gray-100">
                <td className="py-2">{s.name}</td>
                <td>{s.username}</td>
                <td>{!s.active ? 'Inactive' : s.locked ? 'Locked' : 'Active'}</td>
                <td className="text-right">
                  <button className="btn btn-outline btn-sm mr-1" disabled={busy} onClick={() => reset(s)}>Reset PIN</button>
                  <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(async () => { await setStudentActive(s.userId, !s.active); await load(); })}>
                    {s.active ? 'Deactivate' : 'Reactivate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
