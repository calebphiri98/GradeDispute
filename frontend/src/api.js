const API_URL = `${(import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '')}/api`;

const getToken = () => localStorage.getItem('token');


const handleSessionExpired = (endpoint, status) => {
  if (status === 401 && endpoint !== '/auth/login') {
    localStorage.clear();
    window.location.href = '/login';
  }
};

const apiRequest = async (endpoint, method = 'GET', data = null, isFormData = false) => {
  const headers = {};
  if (getToken()) headers['Authorization'] = `Bearer ${getToken()}`;
  if (!isFormData) headers['Content-Type'] = 'application/json';

  const config = { method, headers };
  if (data) config.body = isFormData ? data : JSON.stringify(data);

  let response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, config);
  } catch {
    throw new Error('Cannot reach the server. Please check your connection.');
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    handleSessionExpired(endpoint, response.status);
    throw new Error(result.message || 'Something went wrong');
  }
  return result;
};

export const api = {
  
  login: (email, password) => apiRequest('/auth/login', 'POST', { email, password }),
  register: (userData) => apiRequest('/auth/register', 'POST', userData),

  
  submitAppeal: (formData) => apiRequest('/appeals', 'POST', formData, true),
  getMyAppeals: () => apiRequest('/appeals/my-appeals'),
  getStudentAppealWindow: () => apiRequest('/appeals/window'),

  
  getStaffAppeals: () => apiRequest('/appeals/staff-cases'),
  getStaffHistory: () => apiRequest('/appeals/staff-history'),
  processAppeal: (appealId, decision, comment) => apiRequest(`/appeals/${appealId}/process`, 'PUT', { decision, comment }),

  
  getProofOfPayment: async (appealId) => {
    const response = await fetch(`${API_URL}/appeals/${appealId}/proof`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!response.ok) {
      handleSessionExpired(`/appeals/${appealId}/proof`, response.status);
      const result = await response.json().catch(() => ({}));
      throw new Error(result.message || 'Could not open the document.');
    }
    return response.blob();
  },

  
  getAppealHistory: (appealId) => apiRequest(`/appeals/${appealId}/history`),

  
  getNotifications: () => apiRequest('/notifications'),
  markNotificationRead: (id) => apiRequest(`/notifications/${id}/read`, 'PUT'),
  markAllNotificationsRead: () => apiRequest('/notifications/read-all', 'PUT'),

  
  getPendingUsers: () => apiRequest('/admin/pending-users'),
  approveUser: (userId, role) => apiRequest(`/admin/approve-user/${userId}`, 'PUT', { role }),
  getAdminReports: () => apiRequest('/admin/reports'),
  getAdminAppealWindow: () => apiRequest('/admin/appeal-window'),
  setAppealWindow: (startDate, endDate) => apiRequest('/admin/appeal-window', 'PUT', { startDate, endDate }),
  recordFurtherAppeal: (appealId, outcome, comment) => apiRequest(`/admin/appeals/${appealId}/further-appeal`, 'PUT', { outcome, comment }),
};