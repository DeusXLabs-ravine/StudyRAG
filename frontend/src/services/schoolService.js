import api from './api';

// Teacher / admin
export const listDepartments = async () => (await api.get('/teacher/departments')).data;
export const createDepartment = async (name) => (await api.post('/teacher/departments', { name })).data;

export const listStudents = async (departmentId) =>
  (await api.get('/teacher/students', { params: departmentId ? { departmentId } : {} })).data;
export const createStudent = async (name, departmentId) =>
  (await api.post('/teacher/students', { name, departmentId })).data;
export const importStudents = async (csv, { departmentId, dryRun }) =>
  (await api.post(`/teacher/students/import?dryRun=${dryRun ? '1' : '0'}`, { csv, departmentId, dryRun })).data;
export const resetPin = async (id) => (await api.post(`/teacher/students/${id}/reset-pin`)).data;
export const setStudentActive = async (id, active) => (await api.patch(`/teacher/students/${id}`, { active })).data;

export const listBanks = async () => (await api.get('/teacher/banks')).data;
export const createBank = async (body) => (await api.post('/teacher/banks', body)).data;
export const getBank = async (id) => (await api.get(`/teacher/banks/${id}`)).data;
export const addBankItems = async (id, items) => (await api.post(`/teacher/banks/${id}/items`, { items })).data;
export const flagItem = async (itemId, flagged) => (await api.patch(`/teacher/items/${itemId}/flag`, { flagged })).data;
export const deleteItem = async (itemId) => (await api.delete(`/teacher/items/${itemId}`)).data;
export const submitBank = async (id) => (await api.post(`/teacher/banks/${id}/submit-review`)).data;
export const approveBank = async (id, attestOriginal) => (await api.post(`/teacher/banks/${id}/approve`, { attestOriginal })).data;
export const retireBank = async (id) => (await api.post(`/teacher/banks/${id}/retire`)).data;
export const assignBank = async (id, departmentId) => (await api.post(`/teacher/banks/${id}/assign`, { departmentId })).data;

export const departmentResults = async (departmentId, bankId) =>
  (await api.get(`/teacher/departments/${departmentId}/results`, { params: bankId ? { bankId } : {} })).data;

// Student
export const listAssignments = async () => (await api.get('/school/assignments')).data;
export const startAttempt = async (bankId) => (await api.post(`/school/banks/${bankId}/start`)).data;
export const submitAttempt = async (attemptId, answers, timeSpentSeconds) =>
  (await api.post(`/school/attempts/${attemptId}/submit`, { answers, timeSpentSeconds })).data;

export const saveAttempt = async (attemptId, answers) => (await api.post(`/school/attempts/${attemptId}/save`, { answers })).data;
export const startRemediation = async (bankId) => (await api.post(`/school/banks/${bankId}/remediate`)).data;
export const updateBank = async (id, timeLimitMinutes) => (await api.patch(`/teacher/banks/${id}`, { timeLimitMinutes })).data;
export const attemptEvents = async (id) => (await api.get(`/teacher/attempts/${id}/events`)).data;
