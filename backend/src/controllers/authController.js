const supabase = require('../config/database');

async function serializeProfile(data) {
  if (!data) return null;

  return {
    id: data.id,
    email: data.email,
    displayName: data.display_name,
    avatarUrl: data.avatar_url,
    age: data.age,
    teachingLevel: data.teaching_level,
    interests: data.interests || [],
    onboardingCompleted: data.onboarding_completed,
    createdAt: data.created_at,
    document_count: data.document_count || 0,
  };
}

/** Role/school block sent to the client so it can route teachers and students. */
async function schoolBlock(user) {
  if (!user?.schoolId) return null;
  const { data } = await supabase.from('schools').select('name, code').eq('id', user.schoolId).limit(1);
  return {
    role: user.role,
    schoolId: user.schoolId,
    departmentId: user.departmentId || null,
    schoolName: data?.[0]?.name || null,
  };
}

async function getProfile(req, res, next) {
  try {
    let { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', req.user.id)
      .single();

    // School accounts are set up by their school, so they skip self-onboarding.
    if (req.user.schoolId && (!data || !data.onboarding_completed)) {
      const member = await supabase
        .from('school_members').select('display_name').eq('school_id', req.user.schoolId).eq('user_id', req.user.id).limit(1);
      const up = await supabase.from('profiles').upsert({
        id: req.user.id,
        email: req.user.email,
        display_name: data?.display_name || member.data?.[0]?.display_name || null,
        teaching_level: data?.teaching_level || 'intermediate',
        interests: data?.interests || [],
        onboarding_completed: true,
        school_id: req.user.schoolId,
        updated_at: new Date().toISOString(),
      }).select().single();
      if (up.error) throw up.error;
      data = up.data;
      error = null;
    }

    if (error && error.code === 'PGRST116') {
      return res.json({ profile: null });
    }
    if (error) throw error;

    const profile = await serializeProfile(data, req.user);
    profile.school = await schoolBlock(req.user);
    res.json({ profile });
  } catch (error) {
    next(error);
  }
}

async function createProfile(req, res, next) {
  try {
    const { displayName, avatarUrl, age, teachingLevel, interests } = req.body;

    const { data, error } = await supabase
      .from('profiles')
      .upsert({
        id: req.user.id,
        email: req.user.email,
        display_name: displayName || null,
        avatar_url: avatarUrl || null,
        age: age || null,
        teaching_level: teachingLevel || 'intermediate',
        interests: interests || [],
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;

    res.json({
      profile: await serializeProfile(data, req.user),
    });

    syncTeachingLevel(teachingLevel || 'intermediate');

    try {
      const { sendWelcomeEmail } = require('../services/emailService');
      sendWelcomeEmail(req.user.email, displayName).catch((err) =>
        console.warn('[Email] Welcome email failed (non-critical):', err.message)
      );
    } catch {
      // Email service is optional in local/dev environments.
    }
  } catch (error) {
    next(error);
  }
}

async function updateProfile(req, res, next) {
  try {
    const updates = {};
    const { displayName, avatarUrl, age, teachingLevel, interests } = req.body;

    if (displayName !== undefined) updates.display_name = displayName;
    if (avatarUrl !== undefined) updates.avatar_url = avatarUrl;
    if (age !== undefined) updates.age = age;
    if (teachingLevel !== undefined) updates.teaching_level = teachingLevel;
    if (interests !== undefined) updates.interests = interests;
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', req.user.id)
      .select()
      .single();

    if (error) throw error;

    res.json({
      profile: await serializeProfile(data, req.user),
    });

    if (teachingLevel !== undefined) {
      syncTeachingLevel(teachingLevel);
    }
  } catch (error) {
    next(error);
  }
}

function syncTeachingLevel(level) {
  supabase
    .rpc('upsert_user_setting', {
      p_key: 'teaching_level',
      p_value: level,
    })
    .then(({ error }) => {
      if (error) {
        console.warn('Non-critical: failed to sync teaching_level:', error.message);
      }
    });
}

module.exports = { getProfile, createProfile, updateProfile };
