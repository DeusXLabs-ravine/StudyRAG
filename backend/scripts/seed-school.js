#!/usr/bin/env node
/**
 * Create a school, a first department and a teacher/admin member.
 *
 *   node scripts/seed-school.js --name "Alpha College" --code alpha \
 *        --teacher teacher@alpha.edu --dept Physics [--role school_admin] [--budget 25]
 *
 * The teacher signs in with the normal magic-link flow using that email; the
 * Supabase user is created (or reused) here and linked to the school. Re-running
 * with the same --code reuses the school. Requires the 20261212 migration.
 */
const supabase = require('../src/config/database');

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return out;
}

async function findUserByEmail(email) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find(u => (u.email || '').toLowerCase() === email.toLowerCase());
    if (hit) return hit;
    if (data.users.length < 200) break;
  }
  return null;
}

async function main() {
  const a = args(process.argv.slice(2));
  if (!a.name || !a.code || !a.teacher) {
    console.error('Usage: node scripts/seed-school.js --name "School" --code slug --teacher email [--dept Physics] [--role teacher|school_admin] [--budget USD]');
    process.exit(2);
  }
  const code = String(a.code).trim().toLowerCase();
  const role = a.role === 'school_admin' ? 'school_admin' : 'teacher';

  let { data: school } = await supabase.from('schools').select('*').eq('code', code).maybeSingle();
  if (!school) {
    const ins = await supabase.from('schools').insert({ name: a.name, code, monthly_budget_usd: a.budget ? Number(a.budget) : null }).select('*').single();
    if (ins.error) throw ins.error;
    school = ins.data;
    console.log(`Created school ${school.name} (${school.code}) id=${school.id}`);
  } else {
    console.log(`Using existing school ${school.name} (${school.code}) id=${school.id}`);
  }

  let departmentId = null;
  if (a.dept) {
    let { data: dept } = await supabase.from('departments').select('*').eq('school_id', school.id).eq('name', a.dept).maybeSingle();
    if (!dept) {
      const ins = await supabase.from('departments').insert({ school_id: school.id, name: a.dept, subject: a.dept }).select('*').single();
      if (ins.error) throw ins.error;
      dept = ins.data;
      console.log(`Created department ${dept.name} id=${dept.id}`);
    }
    departmentId = dept.id;
  }

  let user = await findUserByEmail(a.teacher);
  if (!user) {
    const created = await supabase.auth.admin.createUser({ email: a.teacher, email_confirm: true });
    if (created.error) throw created.error;
    user = created.data.user;
    console.log(`Created account for ${a.teacher}`);
  }
  const up = await supabase.from('school_members').upsert(
    { school_id: school.id, user_id: user.id, role, department_id: departmentId, display_name: a.teacher, active: true },
    { onConflict: 'school_id,user_id' },
  );
  if (up.error) throw up.error;
  console.log(`Linked ${a.teacher} as ${role}. They can now sign in with their email.`);
}

main().then(() => process.exit(0)).catch(e => { console.error('seed-school failed:', e?.message || e); process.exit(1); });
