import { Navigate } from 'react-router-dom';
import useAuthStore from '../../store/authStore';

// Where each kind of account lands after sign-in.
export function landingPath(profile) {
  const role = profile?.school?.role;
  if (role === 'teacher' || role === 'school_admin') return '/teach';
  if (role === 'student') return '/assignments';
  return '/library';
}

export default function RoleRedirect() {
  const profile = useAuthStore((s) => s.profile);
  return <Navigate to={landingPath(profile)} replace />;
}
